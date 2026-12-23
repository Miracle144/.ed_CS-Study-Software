const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');

const courseCodeSchema = z.string().trim().min(1).max(50);
const courseIdSchema = z.string().uuid();

const courseFields = [
  'id',
  'code',
  'title',
  'status',
  'sort_order',
  'created_at',
  'updated_at',
];

const resourceFields = [
  'id',
  'course_id',
  'uploaded_by',
  'title',
  'description',
  'resource_type',
  'academic_session',
  'semester',
  'is_verified',
  'is_published',
  'created_at',
  'updated_at',
];

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}

function invalidRequest(res, error) {
  return res.status(400).json({
    error: 'Invalid request',
    details: error.issues.map(({ path, message }) => ({
      path: path.join('.'),
      message,
    })),
  });
}

function resourceSummary(resource) {
  return Object.fromEntries(
    resourceFields
      .filter((field) => resource[field] !== undefined)
      .map((field) => [field, resource[field]]),
  );
}

async function rollbackTransaction(client, error) {
  try {
    await client.query('ROLLBACK');
  } catch (rollbackError) {
    throw new AggregateError(
      [error, rollbackError],
      'Course waitlist update failed and the transaction rollback also failed',
    );
  }
}

function createCoursesRouter({ getPool = () => require('../db') } = {}) {
  const router = express.Router();

  router.use(requireAuth);

  router.get('/', asyncRoute(async (req, res) => {
    const result = await getPool().query(
      `SELECT c.${courseFields.join(', c.')},
              EXISTS (
                SELECT 1
                FROM enrollments enrollment
                WHERE enrollment.course_id = c.id
                  AND enrollment.user_id = $1
              ) AS is_enrolled,
              EXISTS (
                SELECT 1
                FROM course_waitlist waitlist
                WHERE waitlist.course_id = c.id
                  AND waitlist.user_id = $1
              ) AS on_waitlist,
              (
                SELECT COUNT(*)::INTEGER
                FROM resources resource
                WHERE resource.course_id = c.id
                  AND resource.is_verified = TRUE
                  AND resource.is_published = TRUE
              ) AS resource_count,
              (
                SELECT COUNT(*)::INTEGER
                FROM course_videos video
                WHERE video.course_id = c.id
              ) AS video_count
       FROM courses c
       ORDER BY c.sort_order, c.code`,
      [req.user.id],
    );

    return res.status(200).json({ courses: result.rows });
  }));

  router.get('/:code', asyncRoute(async (req, res) => {
    const parsedCode = courseCodeSchema.safeParse(req.params.code);

    if (!parsedCode.success) {
      return invalidRequest(res, parsedCode.error);
    }

    const pool = getPool();
    const courseResult = await pool.query(
      `SELECT ${courseFields.join(', ')}
       FROM courses
       WHERE code = $1`,
      [parsedCode.data],
    );
    const course = courseResult.rows[0];

    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const resourceResult = await pool.query(
      `SELECT ${resourceFields.join(', ')}
       FROM resources
       WHERE course_id = $1
         AND is_verified = TRUE
         AND is_published = TRUE
       ORDER BY created_at DESC, title`,
      [course.id],
    );
    const videoResult = await pool.query(
      `SELECT id, course_id, title, video_url, position, created_at
       FROM course_videos
       WHERE course_id = $1
       ORDER BY position, created_at`,
      [course.id],
    );

    return res.status(200).json({
      course,
      resources: resourceResult.rows.map(resourceSummary),
      videos: videoResult.rows,
    });
  }));

  router.post('/:id/waitlist', asyncRoute(async (req, res) => {
    const parsedId = courseIdSchema.safeParse(req.params.id);

    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }

    const client = await getPool().connect();
    let transactionOpen = false;

    try {
      await client.query('BEGIN');
      transactionOpen = true;

      const courseResult = await client.query(
        `SELECT id, status
         FROM courses
         WHERE id = $1
         FOR UPDATE`,
        [parsedId.data],
      );
      const course = courseResult.rows[0];

      if (!course) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return res.status(404).json({ error: 'Course not found' });
      }

      if (course.status !== 'coming_soon') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return res.status(409).json({ error: 'Course is not accepting waitlist requests' });
      }

      const existingResult = await client.query(
        `SELECT id
         FROM course_waitlist
         WHERE user_id = $1 AND course_id = $2`,
        [req.user.id, course.id],
      );

      let onWaitlist;

      if (existingResult.rows[0]) {
        await client.query(
          `DELETE FROM course_waitlist
           WHERE user_id = $1 AND course_id = $2`,
          [req.user.id, course.id],
        );
        onWaitlist = false;
      } else {
        await client.query(
          `INSERT INTO course_waitlist (user_id, course_id)
           VALUES ($1, $2)
           ON CONFLICT (user_id, course_id) DO NOTHING`,
          [req.user.id, course.id],
        );
        onWaitlist = true;
      }

      await client.query('COMMIT');
      transactionOpen = false;
      return res.status(200).json({ on_waitlist: onWaitlist });
    } catch (error) {
      if (transactionOpen) {
        await rollbackTransaction(client, error);
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  return router;
}

const router = createCoursesRouter();
router.createCoursesRouter = createCoursesRouter;

module.exports = router;
