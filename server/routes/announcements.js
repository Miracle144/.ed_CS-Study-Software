const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');

const announcementIdSchema = z.string().uuid();
const announcementCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  course_id: z.string().uuid().nullable().optional(),
});

const announcementFields = [
  'id',
  'created_by',
  'course_id',
  'title',
  'body',
  'published_at',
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

function createAnnouncementsRouter({ getPool = () => require('../db') } = {}) {
  const router = express.Router();

  router.use(requireAuth);

  router.get('/', asyncRoute(async (req, res) => {
    const result = await getPool().query(
      `SELECT announcement.${announcementFields.join(', announcement.')},
              (notification_read.user_id IS NOT NULL) AS is_read
       FROM announcements announcement
       LEFT JOIN notification_reads notification_read
         ON notification_read.announcement_id = announcement.id
        AND notification_read.user_id = $1
       WHERE announcement.published_at IS NOT NULL
         AND announcement.published_at <= NOW()
       ORDER BY announcement.published_at DESC, announcement.created_at DESC`,
      [req.user.id],
    );

    return res.status(200).json({ announcements: result.rows });
  }));

  router.post('/', requireRole('admin', 'content_manager'), asyncRoute(async (req, res) => {
    const parsed = announcementCreateSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const result = await getPool().query(
      `INSERT INTO announcements (created_by, course_id, title, body, published_at)
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING ${announcementFields.join(', ')}`,
      [
        req.user.id,
        parsed.data.course_id ?? null,
        parsed.data.title,
        parsed.data.body,
      ],
    );
    const announcement = result.rows[0];

    if (!announcement) {
      throw new Error('Announcement insert did not return the created announcement');
    }

    return res.status(201).json({ announcement });
  }));

  router.post('/:id/read', asyncRoute(async (req, res) => {
    const parsedId = announcementIdSchema.safeParse(req.params.id);

    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }

    const result = await getPool().query(
      `WITH available AS (
         SELECT id
         FROM announcements
         WHERE id = $2
           AND published_at IS NOT NULL
           AND published_at <= NOW()
       ),
       inserted AS (
         INSERT INTO notification_reads (user_id, announcement_id)
         SELECT $1, available.id
         FROM available
         ON CONFLICT (user_id, announcement_id) DO NOTHING
         RETURNING announcement_id
       )
       SELECT EXISTS (SELECT 1 FROM available) AS available`,
      [req.user.id, parsedId.data],
    );

    if (!result.rows[0]?.available) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    return res.status(200).json({ is_read: true });
  }));

  return router;
}

const router = createAnnouncementsRouter();
router.createAnnouncementsRouter = createAnnouncementsRouter;

module.exports = router;
