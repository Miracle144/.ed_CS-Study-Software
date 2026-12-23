const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');

const userSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
});

const founderConfirmationSchema = z.object({
  user_id: z.string().uuid(),
  payment_ref: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(2000).optional(),
});

const userSummaryFields = [
  'id',
  'full_name',
  'email',
  'username',
  'role',
  'tier',
  'tier_expires_at',
  'is_active',
  'created_at',
];

function userSummary(user) {
  return Object.fromEntries(userSummaryFields.map((field) => [field, user[field]]));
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

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}

function createAdminRouter({ getPool = () => require('../db') } = {}) {
  const router = express.Router();

  router.use(requireAuth, requireRole('admin'));

  router.get('/users', asyncRoute(async (req, res) => {
    const parsed = userSearchSchema.safeParse(req.query);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const pattern = `%${parsed.data.q || ''}%`;
    const result = await getPool().query(
      `SELECT ${userSummaryFields.join(', ')}
       FROM users
       WHERE username ILIKE $1 OR email ILIKE $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [pattern],
    );

    return res.status(200).json({ users: result.rows.map(userSummary) });
  }));

  router.post('/founders/confirm', asyncRoute(async (req, res) => {
    const parsed = founderConfirmationSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const pool = getPool();
    const client = await pool.connect();
    let transactionOpen = false;

    try {
      await client.query('BEGIN');
      transactionOpen = true;

      const targetResult = await client.query(
        `SELECT ${userSummaryFields.join(', ')}
         FROM users
         WHERE id = $1
         FOR UPDATE`,
        [parsed.data.user_id],
      );
      const targetUser = targetResult.rows[0];

      if (!targetUser) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return res.status(404).json({ error: 'User not found' });
      }

      if (targetUser.tier === 'founder') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return res.status(409).json({ error: 'User is already a founder' });
      }

      const updatedResult = await client.query(
        `UPDATE users
         SET tier = 'founder',
             tier_expires_at = NULL,
             updated_at = NOW()
         WHERE id = $1
         RETURNING ${userSummaryFields.join(', ')}`,
        [targetUser.id],
      );
      const updatedUser = updatedResult.rows[0];

      if (!updatedUser) {
        throw new Error('Founder tier update did not return the updated user');
      }

      const auditResult = await client.query(
        `INSERT INTO founder_audit_log (user_id, granted_by, payment_ref, notes)
         VALUES ($1, $2, $3, $4)
         RETURNING id, user_id, granted_by, payment_ref, notes, created_at`,
        [
          targetUser.id,
          req.user.id,
          parsed.data.payment_ref || null,
          parsed.data.notes || null,
        ],
      );
      const auditLog = auditResult.rows[0];

      if (!auditLog) {
        throw new Error('Founder audit insert did not return the audit entry');
      }

      await client.query('COMMIT');
      transactionOpen = false;

      return res.status(200).json({
        user: userSummary(updatedUser),
        audit_log: auditLog,
      });
    } catch (error) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            'Founder confirmation failed and the transaction rollback also failed',
          );
        }
      }

      throw error;
    } finally {
      client.release();
    }
  }));

  router.get('/founders/audit', asyncRoute(async (_req, res) => {
    const result = await getPool().query(
      `SELECT audit.id, audit.user_id, audit.granted_by, audit.payment_ref,
              audit.notes, audit.created_at,
              target_user.full_name AS user_full_name,
              target_user.username AS user_username,
              target_user.email AS user_email,
              admin_user.username AS admin_username
       FROM founder_audit_log audit
       JOIN users target_user ON target_user.id = audit.user_id
       JOIN users admin_user ON admin_user.id = audit.granted_by
       ORDER BY audit.created_at DESC
       LIMIT $1`,
      [50],
    );

    return res.status(200).json({ audit_log: result.rows });
  }));

  return router;
}

const router = createAdminRouter();
router.createAdminRouter = createAdminRouter;

module.exports = router;
