const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');

const noteSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  course_id: z.string().uuid().optional(),
});

const noteCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(20000),
  course_id: z.string().uuid().nullable().optional(),
  resource_id: z.string().uuid().nullable().optional(),
});

const notePatchSchema = noteCreateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field is required',
  });

const noteIdSchema = z.string().uuid();
const noteFields = [
  'id',
  'user_id',
  'course_id',
  'resource_id',
  'title',
  'content',
  'created_at',
  'updated_at',
];
const patchableFields = ['title', 'content', 'course_id', 'resource_id'];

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

function createNotesRouter({ getPool = () => require('../db') } = {}) {
  const router = express.Router();

  router.use(requireAuth);

  router.get('/', asyncRoute(async (req, res) => {
    const parsed = noteSearchSchema.safeParse(req.query);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const values = [req.user.id];
    const conditions = ['user_id = $1'];

    if (parsed.data.course_id) {
      values.push(parsed.data.course_id);
      conditions.push(`course_id = $${values.length}`);
    }

    if (parsed.data.q) {
      values.push(`%${parsed.data.q}%`);
      conditions.push(
        `(title ILIKE $${values.length} OR content ILIKE $${values.length})`,
      );
    }

    const result = await getPool().query(
      `SELECT ${noteFields.join(', ')}
       FROM notes
       WHERE ${conditions.join('\n         AND ')}
       ORDER BY updated_at DESC, created_at DESC`,
      values,
    );

    return res.status(200).json({ notes: result.rows });
  }));

  router.post('/', asyncRoute(async (req, res) => {
    const parsed = noteCreateSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const result = await getPool().query(
      `INSERT INTO notes (user_id, course_id, resource_id, title, content)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${noteFields.join(', ')}`,
      [
        req.user.id,
        parsed.data.course_id ?? null,
        parsed.data.resource_id ?? null,
        parsed.data.title,
        parsed.data.content,
      ],
    );
    const note = result.rows[0];

    if (!note) {
      throw new Error('Note insert did not return the created note');
    }

    return res.status(201).json({ note });
  }));

  router.patch('/:id', asyncRoute(async (req, res) => {
    const parsedId = noteIdSchema.safeParse(req.params.id);
    const parsedBody = notePatchSchema.safeParse(req.body);

    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }
    if (!parsedBody.success) {
      return invalidRequest(res, parsedBody.error);
    }

    const values = [];
    const assignments = [];

    for (const field of patchableFields) {
      if (Object.hasOwn(parsedBody.data, field)) {
        values.push(parsedBody.data[field]);
        assignments.push(`${field} = $${values.length}`);
      }
    }

    values.push(parsedId.data, req.user.id);
    const result = await getPool().query(
      `UPDATE notes
       SET ${assignments.join(', ')},
           updated_at = NOW()
       WHERE id = $${values.length - 1}
         AND user_id = $${values.length}
       RETURNING ${noteFields.join(', ')}`,
      values,
    );
    const note = result.rows[0];

    if (!note) {
      return res.status(404).json({ error: 'Note not found' });
    }

    return res.status(200).json({ note });
  }));

  router.delete('/:id', asyncRoute(async (req, res) => {
    const parsedId = noteIdSchema.safeParse(req.params.id);

    if (!parsedId.success) {
      return invalidRequest(res, parsedId.error);
    }

    const result = await getPool().query(
      `DELETE FROM notes
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [parsedId.data, req.user.id],
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Note not found' });
    }

    return res.status(204).end();
  }));

  return router;
}

const router = createNotesRouter();
router.createNotesRouter = createNotesRouter;

module.exports = router;
