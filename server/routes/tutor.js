const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const { createGeminiProvider } = require('../lib/aiProvider');

const chatSchema = z.object({
  courseId: z.string().uuid(),
  resourceId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant', 'model']),
    content: z.string().max(8000),
  })).max(100).optional(),
});

const noteSummarySchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().min(1).max(20000)
    .refine((content) => content.trim().length > 0),
});

const systemInstructions = [
  'You are the .ed course AI Tutor.',
  'Teach step by step and explain the reasoning in clear, student-friendly language.',
  'Ground factual answers in the supplied course excerpts.',
  'If the excerpts do not cover the question, clearly say that the uploaded PDFs do not cover it and distinguish any general explanation from course material.',
  'Do not dump a raw final answer without explanation; guide the student through the idea.',
].join(' ');

const noteSummaryInstructions = [
  'You are the .ed study-notes assistant.',
  'Summarize only the student-provided note text faithfully and concisely.',
  'Preserve important definitions, steps, and formulas without adding unsupported facts.',
  'Return a clear summary that is useful for revision.',
].join(' ');

function getDailyLimit() {
  const raw = process.env.TUTOR_DAILY_LIMIT;
  if (raw === undefined || raw.trim() === '') {
    return 20;
  }

  const limit = Number(raw);
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('TUTOR_DAILY_LIMIT must be a positive integer');
  }
  return limit;
}

async function reserveStudentQuota(pool, userId) {
  const dailyLimit = getDailyLimit();
  const result = await pool.query(
    `INSERT INTO tutor_usage (user_id, usage_date, message_count)
     VALUES ($1, CURRENT_DATE, 1)
     ON CONFLICT (user_id, usage_date)
     DO UPDATE SET message_count = tutor_usage.message_count + 1
     WHERE tutor_usage.message_count < $2
     RETURNING message_count, usage_date::text AS usage_date`,
    [userId, dailyLimit],
  );
  return { dailyLimit, reservation: result.rows[0] };
}

async function releaseStudentQuota(pool, userId, reservation, logger, requestName) {
  if (!reservation) return;

  try {
    await pool.query(
      `UPDATE tutor_usage
       SET message_count = GREATEST(message_count - 1, 0)
       WHERE user_id = $1
         AND usage_date = $2::date`,
      [userId, reservation.usage_date],
    );
  } catch (releaseError) {
    logger.error(`Failed to release AI Tutor quota after ${requestName} failure`, releaseError);
  }
}

function remainingQuota(reservation, dailyLimit) {
  return reservation
    ? Math.max(0, dailyLimit - reservation.message_count)
    : null;
}

function createTutorRouter({
  getPool = () => require('../db'),
  aiProvider = createGeminiProvider(),
  logger = console,
} = {}) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/usage', async (req, res, next) => {
    try {
      if (req.user.role !== 'student') {
        return res.status(200).json({ remainingToday: null });
      }

      const dailyLimit = getDailyLimit();
      const result = await getPool().query(
        `SELECT message_count
         FROM tutor_usage
         WHERE user_id = $1
           AND usage_date = CURRENT_DATE`,
        [req.user.id],
      );
      const used = result.rows[0]?.message_count || 0;
      return res.status(200).json({ remainingToday: Math.max(0, dailyLimit - used) });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/chat', async (req, res, next) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid request',
        details: parsed.error.issues.map(({ path, message }) => ({
          path: path.join('.'),
          message,
        })),
      });
    }

    const {
      courseId,
      resourceId,
      message,
      history = [],
    } = parsed.data;
    const pool = getPool();
    let quotaReservation;
    let dailyLimit;

    try {
      const courseResult = await pool.query(
        'SELECT id FROM courses WHERE id = $1',
        [courseId],
      );
      if (!courseResult.rows[0]) {
        return res.status(404).json({ error: 'Course not found' });
      }

      if (req.user.role === 'student') {
        const quota = await reserveStudentQuota(pool, req.user.id);
        dailyLimit = quota.dailyLimit;
        quotaReservation = quota.reservation;
        if (!quotaReservation) {
          return res.status(429).json({
            error: "You've reached today's AI Tutor limit. Try again tomorrow.",
          });
        }
      }

      const values = [courseId, message];
      let resourceFilter = '';
      if (resourceId) {
        values.push(resourceId);
        resourceFilter = `AND chunk.resource_id = $${values.length}`;
      }
      const searchResult = await pool.query(
        `SELECT chunk.resource_id, resource.title, chunk.content
         FROM resource_chunks chunk
         JOIN resources resource ON resource.id = chunk.resource_id
         WHERE chunk.course_id = $1
           AND resource.is_verified = TRUE
           AND resource.is_published = TRUE
           AND to_tsvector('english', chunk.content)
             @@ plainto_tsquery('english', $2)
           ${resourceFilter}
         ORDER BY ts_rank(
           to_tsvector('english', chunk.content),
           plainto_tsquery('english', $2)
         ) DESC, chunk.chunk_index
         LIMIT 5`,
        values,
      );

      let chunks = searchResult.rows;
      if (chunks.length === 0 && resourceId) {
        const fallbackResult = await pool.query(
          `SELECT chunk.resource_id, resource.title, chunk.content
           FROM resource_chunks chunk
           JOIN resources resource ON resource.id = chunk.resource_id
           WHERE chunk.course_id = $1
             AND chunk.resource_id = $2
             AND resource.is_verified = TRUE
             AND resource.is_published = TRUE
           ORDER BY chunk.chunk_index
           LIMIT 5`,
          [courseId, resourceId],
        );
        chunks = fallbackResult.rows;
      }

      const excerpts = chunks.length
        ? chunks.map(({ title, content }, index) => `[${index + 1}] ${title}\n${content}`).join('\n\n')
        : 'No matching excerpts were found in the uploaded course PDFs.';
      const reply = await aiProvider.generateReply({
        systemPrompt: `${systemInstructions}\n\nCourse excerpts:\n${excerpts}`,
        history: history.slice(-6),
        message,
      });
      const sourceMap = new Map();
      for (const chunk of chunks) {
        sourceMap.set(chunk.resource_id, {
          resourceId: chunk.resource_id,
          title: chunk.title,
        });
      }

      return res.status(200).json({
        reply,
        sources: [...sourceMap.values()],
        remainingToday: remainingQuota(quotaReservation, dailyLimit),
      });
    } catch (error) {
      await releaseStudentQuota(pool, req.user.id, quotaReservation, logger, 'request');
      logger.error('AI Tutor request failed', error);
      return res.status(502).json({
        error: 'The AI Tutor is temporarily unavailable. Please try again.',
      });
    }
  });

  router.post('/summarize-note', async (req, res) => {
    const parsed = noteSummarySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid request',
        details: parsed.error.issues.map(({ path, message }) => ({
          path: path.join('.'),
          message,
        })),
      });
    }

    const pool = getPool();
    let quotaReservation;
    let dailyLimit;

    try {
      if (req.user.role === 'student') {
        const quota = await reserveStudentQuota(pool, req.user.id);
        dailyLimit = quota.dailyLimit;
        quotaReservation = quota.reservation;
        if (!quotaReservation) {
          return res.status(429).json({
            error: "You've reached today's AI Tutor limit. Try again tomorrow.",
          });
        }
      }

      const summary = await aiProvider.generateReply({
        systemPrompt: noteSummaryInstructions,
        history: [],
        message: `Note title: ${parsed.data.title}\n\nNote content:\n${parsed.data.content}`,
      });

      return res.status(200).json({
        summary,
        remainingToday: remainingQuota(quotaReservation, dailyLimit),
      });
    } catch (error) {
      await releaseStudentQuota(
        pool,
        req.user.id,
        quotaReservation,
        logger,
        'note summary',
      );
      logger.error('AI note summary request failed', error);
      return res.status(502).json({
        error: 'The AI note summary is temporarily unavailable. Please try again.',
      });
    }
  });

  router.use((error, _req, res, _next) => {
    logger.error('AI Tutor usage request failed', error);
    return res.status(500).json({ error: 'AI Tutor usage is unavailable' });
  });

  return router;
}

const router = createTutorRouter();
router.createTutorRouter = createTutorRouter;

module.exports = router;
