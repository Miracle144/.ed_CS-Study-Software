const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');

const tierSchema = z.object({
  tier: z.enum(['standard', 'founder']),
});

const tierAmounts = {
  standard: 300000,
  founder: 500000,
};

const paymentUserFields = 'id, user_id, reference, tier, amount_kobo, status, paystack_response, paid_at, created_at';

function getPaystackSecret() {
  if (!process.env.PAYSTACK_SECRET_KEY) {
    throw new Error('PAYSTACK_SECRET_KEY must be configured');
  }

  return process.env.PAYSTACK_SECRET_KEY;
}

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

function rollbackResult(status, error) {
  return { ok: false, status, error };
}

async function applySuccessfulPayment(pool, {
  reference,
  amount,
  paystackResponse,
  userId,
}) {
  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const result = await client.query(
      `SELECT ${paymentUserFields}
       FROM payments
       WHERE reference = $1
       FOR UPDATE`,
      [reference],
    );
    const payment = result.rows[0];

    if (!payment || (userId && payment.user_id !== userId)) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return rollbackResult(404, 'Payment not found');
    }

    if (amount !== payment.amount_kobo) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return rollbackResult(400, 'Payment amount does not match');
    }

    if (payment.status === 'success') {
      await client.query('COMMIT');
      transactionOpen = false;
      return { ok: true, payment, alreadyProcessed: true };
    }

    if (payment.status !== 'pending') {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return rollbackResult(409, 'Payment is not pending');
    }

    const updatedPaymentResult = await client.query(
      `UPDATE payments
       SET status = 'success',
           paystack_response = $2,
           paid_at = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING ${paymentUserFields}`,
      [payment.id, paystackResponse],
    );
    const updatedPayment = updatedPaymentResult.rows[0];

    if (!updatedPayment) {
      throw new Error('Payment update did not return the successful payment');
    }

    const updatedUserResult = await client.query(
      `UPDATE users
       SET tier = $1,
           tier_expires_at = CASE
             WHEN $1 = 'founder' THEN NULL
             ELSE GREATEST(COALESCE(tier_expires_at, NOW()), NOW())
                  + INTERVAL '6 months'
           END,
           updated_at = NOW()
       WHERE id = $2
       RETURNING id, tier, tier_expires_at`,
      [payment.tier, payment.user_id],
    );
    const updatedUser = updatedUserResult.rows[0];

    if (!updatedUser) {
      throw new Error('Payment user tier update did not return the updated user');
    }

    await client.query('COMMIT');
    transactionOpen = false;

    return {
      ok: true,
      payment: updatedPayment,
      user: updatedUser,
      alreadyProcessed: false,
    };
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          'Payment processing failed and the transaction rollback also failed',
        );
      }
    }

    throw error;
  } finally {
    client.release();
  }
}

function webhookSignatureIsValid(req) {
  if (!Buffer.isBuffer(req.body)) {
    return false;
  }

  const paystackSignature = req.get('paystack-signature');
  const webhookSecret = process.env.PAYSTACK_WEBHOOK_SECRET;
  const signature = paystackSignature && webhookSecret
    ? paystackSignature
    : req.get('x-paystack-signature');
  const secret = paystackSignature && webhookSecret
    ? webhookSecret
    : process.env.PAYSTACK_SECRET_KEY;

  if (!signature || !secret || !/^[a-f0-9]{128}$/i.test(signature)) {
    return false;
  }

  const expected = crypto.createHmac('sha512', secret).update(req.body).digest();
  const provided = Buffer.from(signature, 'hex');

  return expected.length === provided.length
    && crypto.timingSafeEqual(expected, provided);
}

function createPaymentsRouter({
  getPool = () => require('../db'),
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  const router = express.Router();

  router.post('/webhook', asyncRoute(async (req, res) => {
    if (!webhookSignatureIsValid(req)) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString('utf8'));
    } catch (_error) {
      return res.status(400).json({ error: 'Invalid webhook body' });
    }

    if (event.event !== 'charge.success') {
      return res.status(200).send('OK');
    }

    const data = event.data;
    if (
      !data
      || data.status !== 'success'
      || typeof data.reference !== 'string'
      || !Number.isInteger(data.amount)
    ) {
      return res.status(200).send('OK');
    }

    await applySuccessfulPayment(getPool(), {
      reference: data.reference,
      amount: data.amount,
      paystackResponse: event,
    });

    return res.status(200).send('OK');
  }));

  router.use(requireAuth);

  router.post('/initialize', asyncRoute(async (req, res) => {
    const parsed = tierSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalidRequest(res, parsed.error);
    }

    const secret = getPaystackSecret();
    const pool = getPool();
    const userResult = await pool.query(
      'SELECT email FROM users WHERE id = $1',
      [req.user.id],
    );
    const user = userResult.rows[0];

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const tier = parsed.data.tier;
    const amount = tierAmounts[tier];
    const reference = crypto.randomUUID();
    const paymentResult = await pool.query(
      `INSERT INTO payments (user_id, reference, tier, amount_kobo, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING id, user_id, reference, tier, amount_kobo, status`,
      [req.user.id, reference, tier, amount],
    );

    if (!paymentResult.rows[0]) {
      throw new Error('Payment initialization did not create a pending payment');
    }

    const requestBody = {
      email: user.email,
      amount,
      reference,
    };

    if (process.env.FRONTEND_URL) {
      requestBody.callback_url = process.env.FRONTEND_URL;
    }

    let providerResponse;
    let providerBody;

    try {
      providerResponse = await fetchImpl(
        'https://api.paystack.co/transaction/initialize',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody),
        },
      );
      providerBody = await providerResponse.json();
    } catch (error) {
      await pool.query(
        `UPDATE payments
         SET status = 'failed', paystack_response = $2
         WHERE reference = $1 AND status = 'pending'`,
        [reference, { error: error.message }],
      );
      return res.status(502).json({ error: 'Unable to initialize payment with Paystack' });
    }

    if (
      !providerResponse.ok
      || providerBody.status !== true
      || !providerBody.data?.authorization_url
      || providerBody.data.reference !== reference
    ) {
      await pool.query(
        `UPDATE payments
         SET status = 'failed', paystack_response = $2
         WHERE reference = $1 AND status = 'pending'`,
        [reference, providerBody],
      );
      return res.status(502).json({ error: 'Unable to initialize payment with Paystack' });
    }

    return res.status(200).json({
      authorization_url: providerBody.data.authorization_url,
      reference,
    });
  }));

  router.get('/verify/:reference', asyncRoute(async (req, res) => {
    const secret = getPaystackSecret();
    const reference = req.params.reference;
    const encodedReference = encodeURIComponent(reference);
    const providerResponse = await fetchImpl(
      `https://api.paystack.co/transaction/verify/${encodedReference}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${secret}` },
      },
    );

    if (!providerResponse.ok) {
      return res.status(502).json({ error: 'Unable to verify payment with Paystack' });
    }

    const providerBody = await providerResponse.json();
    const data = providerBody.data;

    if (
      providerBody.status !== true
      || !data
      || data.status !== 'success'
      || data.reference !== reference
      || !Number.isInteger(data.amount)
    ) {
      return res.status(400).json({ error: 'Paystack payment verification failed' });
    }

    const result = await applySuccessfulPayment(getPool(), {
      reference,
      amount: data.amount,
      paystackResponse: providerBody,
      userId: req.user.id,
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    return res.status(200).json({
      status: 'success',
      reference,
      tier: result.payment.tier,
    });
  }));

  return router;
}

const router = createPaymentsRouter();
router.createPaymentsRouter = createPaymentsRouter;

module.exports = router;
