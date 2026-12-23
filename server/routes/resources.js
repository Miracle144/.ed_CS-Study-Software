const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');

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
  r2_object_key: z.string().trim().min(1).max(1000),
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
  return Object.fromEntries(
    publicResourceFields
      .filter((field) => resource[field] !== undefined)
      .map((field) => [field, resource[field]]),
  );
}

function createResourcesRouter({ getPool = () => require('../db') } = {}) {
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
      `SELECT ${publicResourceFields.join(', ')}
       FROM resources
       WHERE ${conditions.join('\n         AND ')}
       ORDER BY created_at DESC, title`,
      values,
    );

    return res.status(200).json({ resources: result.rows.map(publicResource) });
  }));

  router.post('/', requireRole('admin', 'content_manager'), asyncRoute(async (req, res) => {
    const parsed = resourceCreateSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const {
      course_id: courseId,
      title,
      resource_type: resourceType,
      academic_session: academicSession,
      semester,
      r2_object_key: r2ObjectKey,
      description,
    } = parsed.data;
    let result;

    try {
      result = await getPool().query(
        `INSERT INTO resources (
           course_id, uploaded_by, title, description, resource_type,
           academic_session, semester, r2_object_key, is_verified, is_published
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, TRUE)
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
        ],
      );
    } catch (error) {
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

    return res.status(201).json({ resource: publicResource(resource) });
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

  return router;
}

const router = createResourcesRouter();
router.createResourcesRouter = createResourcesRouter;

module.exports = router;
