const express = require('express');
const multer = require('multer');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');
const defaultR2 = require('../lib/r2');
const defaultPdfParser = require('../lib/pdfParser');

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 7 },
});

const resourceSearchSchema = z.object({
  course_id: z.string().uuid().optional(),
  resource_type: z.string().trim().min(1).max(50).optional(),
  semester: z.string().trim().min(1).max(50).optional(),
  academic_session: z.string().trim().min(1).max(50).optional(),
  q: z.string().trim().max(100).optional(),
});

const resourceCreateSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  resource_type: z.string().trim().min(1).max(50),
  academic_session: z.string().trim().min(1).max(50),
  semester: z.string().trim().min(1).max(50),
  description: z.string().trim().max(2000).nullable().optional(),
});

const resourceActivitySchema = z.object({
  activity_type: z.enum(['opened', 'downloaded', 'completed']),
});
const resourceIdSchema = z.string().uuid();
const publicResourceFields = [
  'id',
  'course_id',
  'uploaded_by',
  'title',
  'description',
  'resource_type',
  'academic_session',
  'semester',
  'file_size_bytes',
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

function publicResource(resource) {
  const result = Object.fromEntries(
    publicResourceFields
      .filter((field) => resource[field] !== undefined)
      .map((field) => [field, resource[field]]),
  );
  if (typeof resource.ai_indexed === 'boolean') {
    result.ai_indexed = resource.ai_indexed;
  }
  return result;
}

function sanitizeFilename(filename) {
  return path.basename(filename, path.extname(filename))
    .normalize('NFKD')
    .replace(/[^\w-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120) || 'resource';
}

function sanitizeCourseCode(code) {
  return code.replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

async function insertResourceChunks(queryable, resourceId, courseId, chunks) {
  for (const [chunkIndex, content] of chunks.entries()) {
    await queryable.query(
      `INSERT INTO resource_chunks (resource_id, course_id, chunk_index, content)
       VALUES ($1, $2, $3, $4)`,
      [resourceId, courseId, chunkIndex, content],
    );
  }
}

function createResourcesRouter({
  getPool = () => require('../db'),
  r2 = defaultR2,
  pdfParser = defaultPdfParser,
  logger = console,
} = {}) {
  const router = express.Router();

  router.use(requireAuth);

  router.get('/', asyncRoute(async (req, res) => {
    const parsed = resourceSearchSchema.safeParse(req.query);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const values = [];
    const conditions = [
      'is_verified = TRUE',
      'is_published = TRUE',
    ];
    const filters = [
      ['course_id', parsed.data.course_id],
      ['resource_type', parsed.data.resource_type],
      ['semester', parsed.data.semester],
      ['academic_session', parsed.data.academic_session],
    ];

    for (const [field, value] of filters) {
      if (value !== undefined) {
        values.push(value);
        conditions.push(`${field} = $${values.length}`);
      }
    }

    if (parsed.data.q) {
      values.push(`%${parsed.data.q}%`);
      conditions.push(
        `(title ILIKE $${values.length} OR COALESCE(description, '') ILIKE $${values.length})`,
      );
    }

    const result = await getPool().query(
      `SELECT ${publicResourceFields.join(', ')},
              EXISTS (
                SELECT 1
                FROM resource_chunks chunk
                WHERE chunk.resource_id = resources.id
              ) AS ai_indexed
       FROM resources
       WHERE ${conditions.join('\n         AND ')}
       ORDER BY created_at DESC, title`,
      values,
    );

    return res.status(200).json({ resources: result.rows.map(publicResource) });
  }));

  router.post('/', requireRole('admin', 'content_manager'), uploadPdf.single('file'), asyncRoute(async (req, res) => {
    const parsed = resourceCreateSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }
    if (!req.file) {
      return res.status(400).json({ error: 'A PDF file is required' });
    }
    if (req.file.mimetype !== 'application/pdf'
        || req.file.buffer.length < 5
        || req.file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return res.status(400).json({ error: 'File must be a valid PDF' });
    }

    const {
      course_id: courseId,
      title,
      resource_type: resourceType,
      academic_session: academicSession,
      semester,
      description,
    } = parsed.data;
    const courseResult = await getPool().query(
      'SELECT code FROM courses WHERE id = $1',
      [courseId],
    );
    const courseCode = courseResult.rows[0]?.code;

    if (!courseCode) {
      return res.status(404).json({ error: 'Course not found' });
    }

    const r2ObjectKey = `${sanitizeCourseCode(courseCode)}/${Date.now()}-${randomUUID()}-${sanitizeFilename(req.file.originalname)}.pdf`;

    try {
      await r2.uploadPdf({
        key: r2ObjectKey,
        body: req.file.buffer,
        contentType: 'application/pdf',
      });
    } catch (error) {
      logger.error('R2 resource upload failed', error);
      return res.status(502).json({ error: 'Resource file upload failed' });
    }

    let result;

    try {
      result = await getPool().query(
        `INSERT INTO resources (
           course_id, uploaded_by, title, description, resource_type,
           academic_session, semester, r2_object_key, file_size_bytes,
           is_verified, is_published
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, TRUE)
         RETURNING ${publicResourceFields.join(', ')}`,
        [
          courseId,
          req.user.id,
          title,
          description ?? null,
          resourceType,
          academicSession,
          semester,
          r2ObjectKey,
          req.file.buffer.length,
        ],
      );
    } catch (error) {
      try {
        await r2.deleteObject(r2ObjectKey);
      } catch (cleanupError) {
        logger.error('R2 resource cleanup failed after database error', cleanupError);
        return res.status(500).json({ error: 'Resource could not be published and uploaded file cleanup failed' });
      }

      if (error.code === '23505'
          && error.constraint === 'resources_duplicate_metadata_unique') {
        return res.status(409).json({ error: 'Resource already exists' });
      }

      throw error;
    }

    const resource = result.rows[0];

    if (!resource) {
      throw new Error('Resource insert did not return the created resource');
    }

    try {
      const chunks = await pdfParser.extractPdfChunks(req.file.buffer);
      if (chunks.length === 0) {
        logger.warn('PDF resource contains no extractable text', { resourceId: resource.id });
      } else {
        await insertResourceChunks(getPool(), resource.id, courseId, chunks);
      }
    } catch (error) {
      logger.error('PDF resource indexing failed', error);
    }

    return res.status(201).json({ resource: publicResource(resource) });
  }));

  router.post('/:id/reindex', requireRole('admin'), asyncRoute(async (req, res) => {
    const parsedId = resourceIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }

    const pool = getPool();
    const resourceResult = await pool.query(
      `SELECT id, course_id, r2_object_key
       FROM resources
       WHERE id = $1`,
      [parsedId.data],
    );
    const resource = resourceResult.rows[0];
    if (!resource) {
      return res.status(404).json({ error: 'Resource not found' });
    }

    let buffer;
    try {
      buffer = await r2.downloadObject(resource.r2_object_key);
    } catch (error) {
      logger.error('R2 resource download for reindex failed', error);
      return res.status(502).json({ error: 'Resource file could not be fetched for indexing' });
    }

    let chunks;
    try {
      chunks = await pdfParser.extractPdfChunks(buffer);
    } catch (error) {
      logger.error('PDF resource reindex parsing failed', error);
      return res.status(422).json({ error: 'PDF text could not be extracted; existing chunks were kept' });
    }
    if (chunks.length === 0) {
      return res.status(422).json({ error: 'No extractable PDF text was found; existing chunks were kept' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM resource_chunks WHERE resource_id = $1', [resource.id]);
      await insertResourceChunks(client, resource.id, resource.course_id, chunks);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return res.status(200).json({ resource_id: resource.id, indexed_chunks: chunks.length });
  }));

  router.get('/:id/file', asyncRoute(async (req, res) => {
    const parsedId = resourceIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }

    const result = await getPool().query(
      `SELECT r2_object_key
       FROM resources
       WHERE id = $1
         AND is_verified = TRUE
         AND is_published = TRUE`,
      [parsedId.data],
    );
    const key = result.rows[0]?.r2_object_key;
    if (!key) {
      return res.status(404).json({ error: 'Resource not found' });
    }

    const url = req.query.download === 'true'
      ? await r2.createDownloadUrl(key, 900, { download: true })
      : await r2.createDownloadUrl(key, 900);
    return res.status(200).json({ url });
  }));

  router.post('/:id/activity', asyncRoute(async (req, res) => {
    const parsedId = resourceIdSchema.safeParse(req.params.id);
    const parsedBody = resourceActivitySchema.safeParse(req.body);

    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }
    if (!parsedBody.success) {
      return invalidRequest(res, parsedBody.error);
    }

    const result = await getPool().query(
      `INSERT INTO resource_activity (user_id, resource_id, activity_type)
       SELECT $1, resource.id, $3
       FROM resources resource
       WHERE resource.id = $2
         AND resource.is_verified = TRUE
         AND resource.is_published = TRUE
       RETURNING id, user_id, resource_id, activity_type, created_at`,
      [req.user.id, parsedId.data, parsedBody.data.activity_type],
    );
    const activity = result.rows[0];

    if (!activity) {
      return res.status(404).json({ error: 'Resource not found' });
    }

    return res.status(201).json({ activity });
  }));

  router.use((error, _req, res, next) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'PDF file must be 25 MB or smaller' });
    }
    if (error instanceof multer.MulterError) {
      return res.status(400).json({ error: 'Invalid PDF upload' });
    }

    logger.error('Resource request failed', error);
    return res.status(500).json({ error: 'Resource request failed' });
  });

  return router;
}

const router = createResourcesRouter();
router.createResourcesRouter = createResourcesRouter;

module.exports = router;
