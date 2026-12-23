const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-payments-jwt-secret';
const PAYSTACK_SECRET_KEY = 'sk_test_payments_secret';
const PAYSTACK_WEBHOOK_SECRET = 'test-webhook-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_USER_ID = '00000000-0000-4000-8000-000000000002';
const REFERENCE = 'ed-payment-reference';
const STANDARD_AMOUNT = 300000;

process.env.JWT_SECRET = JWT_SECRET;
process.env.PAYSTACK_SECRET_KEY = PAYSTACK_SECRET_KEY;
process.env.PAYSTACK_WEBHOOK_SECRET = PAYSTACK_WEBHOOK_SECRET;

function createApp(pool, fetchImpl = async () => {
  throw new Error('Unexpected Paystack request');
}) {
  const { createPaymentsRouter } = require('../routes/payments');
  const { createApp: createExpressApp } = require('../index');

  const paymentsRouter = createPaymentsRouter({
    getPool: () => pool,
    fetchImpl,
  });

  return createExpressApp({ paymentsRouter });
}

function tokenFor(userId = USER_ID) {
  return jwt.sign({ role: 'student', tier: 'free' }, JWT_SECRET, { subject: userId });
}

async function withServer(app, callback) {
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const address = server.address();
    return await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function responseJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function paymentRow(overrides = {}) {
  return {
    id: 'payment-1',
    user_id: USER_ID,
    reference: REFERENCE,
    tier: 'standard',
    amount_kobo: STANDARD_AMOUNT,
    status: 'pending',
    paystack_response: null,
    paid_at: null,
    created_at: '2026-12-23T00:00:00.000Z',
    ...overrides,
  };
}

function createTransactionPool(initialPayment = paymentRow()) {
  const events = [];
  let payment = initialPayment && { ...initialPayment };
  let user = {
    id: initialPayment?.user_id || USER_ID,
    tier: 'free',
    tier_expires_at: null,
  };
  let userUpdates = 0;

  const client = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      events.push({ statement, values });

      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) {
        return { rows: [] };
      }

      if (/^SELECT[\s\S]+FROM payments[\s\S]+FOR UPDATE$/i.test(statement)) {
        return {
          rows: payment && payment.reference === values[0] ? [payment] : [],
        };
      }

      if (/^UPDATE payments/i.test(statement)) {
        payment = {
          ...payment,
          status: 'success',
          paystack_response: values[1],
          paid_at: '2026-12-23T00:00:00.000Z',
        };
        return { rows: [payment] };
      }

      if (/^UPDATE users/i.test(statement)) {
        userUpdates += 1;
        const [tier, userId] = values;
        user = {
          ...user,
          id: userId,
          tier,
          tier_expires_at: tier === 'founder' ? null : '2027-06-23T00:00:00.000Z',
        };
        return { rows: [user] };
      }

      throw new Error(`Unexpected transaction query: ${statement}`);
    },
    release() {
      events.push({ statement: 'RELEASE', values: [] });
    },
  };

  return {
    events,
    get payment() {
      return payment;
    },
    get user() {
      return user;
    },
    get userUpdates() {
      return userUpdates;
    },
    pool: {
      async query() {
        throw new Error('Unexpected pool query');
      },
      async connect() {
        events.push({ statement: 'CONNECT', values: [] });
        return client;
      },
    },
  };
}

test('payment initialization requires authentication', async () => {
  const pool = createTransactionPool().pool;

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/payments/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'standard' }),
    });

    assert.equal(response.status, 401);
  });
});

test('initialization creates a pending payment and sends the configured amount to Paystack', async () => {
  const queries = [];
  const pool = {
    async query(sql, values) {
      queries.push({ sql, values });

      if (/SELECT email FROM users/i.test(sql)) {
        return { rows: [{ email: 'student@example.com' }] };
      }
      if (/INSERT INTO payments/i.test(sql)) {
        return {
          rows: [paymentRow({
            user_id: values[0],
            reference: values[1],
            tier: values[2],
            amount_kobo: values[3],
          })],
        };
      }

      throw new Error(`Unexpected query: ${sql}`);
    },
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return responseJson({
      status: true,
      data: {
        authorization_url: 'https://checkout.paystack.com/example',
        reference: request.body.reference,
      },
    });
  };

  await withServer(createApp(pool, fetchImpl), async (url) => {
    const response = await fetch(`${url}/api/payments/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tier: 'standard' }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.authorization_url, 'https://checkout.paystack.com/example');
    assert.equal(body.reference, request.body.reference);
  });

  assert.equal(request.url, 'https://api.paystack.co/transaction/initialize');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers.Authorization, `Bearer ${PAYSTACK_SECRET_KEY}`);
  assert.equal(request.body.amount, STANDARD_AMOUNT);
  assert.equal(request.body.email, 'student@example.com');
  assert.match(request.body.reference, /^[0-9a-f-]{36}$/i);
  assert.match(queries[1].sql, /'pending'/i);
  assert.equal(queries[1].values[3], STANDARD_AMOUNT);
});

test('founder initialization uses the founder price', async () => {
  const queries = [];
  const pool = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (/SELECT email FROM users/i.test(sql)) {
        return { rows: [{ email: 'student@example.com' }] };
      }
      if (/INSERT INTO payments/i.test(sql)) {
        return { rows: [{ id: 'payment-2' }] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
  let amount;
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    amount = body.amount;
    return responseJson({
      status: true,
      data: { authorization_url: 'https://checkout.paystack.com/founder', reference: body.reference },
    });
  };

  await withServer(createApp(pool, fetchImpl), async (url) => {
    const response = await fetch(`${url}/api/payments/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tier: 'founder' }),
    });

    assert.equal(response.status, 200);
  });

  assert.equal(amount, 500000);
  assert.equal(queries[1].values[3], 500000);
});

test('verification rejects a Paystack amount mismatch without updating payment or user', async () => {
  const transaction = createTransactionPool();
  const fetchImpl = async () => responseJson({
    status: true,
    data: {
      status: 'success',
      reference: REFERENCE,
      amount: STANDARD_AMOUNT + 1,
    },
  });

  await withServer(createApp(transaction.pool, fetchImpl), async (url) => {
    const response = await fetch(`${url}/api/payments/verify/${REFERENCE}`, {
      headers: { Authorization: `Bearer ${tokenFor()}` },
    });

    assert.equal(response.status, 400);
  });

  assert.equal(transaction.userUpdates, 0);
  assert.equal(transaction.payment.status, 'pending');
  assert.ok(transaction.events.some(({ statement }) => statement === 'ROLLBACK'));
});

test('verification rejects a payment owned by a different user', async () => {
  const transaction = createTransactionPool(paymentRow({ user_id: OTHER_USER_ID }));
  const fetchImpl = async () => responseJson({
    status: true,
    data: {
      status: 'success',
      reference: REFERENCE,
      amount: STANDARD_AMOUNT,
    },
  });

  await withServer(createApp(transaction.pool, fetchImpl), async (url) => {
    const response = await fetch(`${url}/api/payments/verify/${REFERENCE}`, {
      headers: { Authorization: `Bearer ${tokenFor(USER_ID)}` },
    });

    assert.equal(response.status, 404);
  });

  assert.equal(transaction.userUpdates, 0);
});

test('successful verification upgrades the user and gives standard tier six months', async () => {
  const transaction = createTransactionPool();
  let requestUrl;
  const fetchImpl = async (url, options) => {
    requestUrl = { url, options };
    return responseJson({
      status: true,
      data: {
        status: 'success',
        reference: REFERENCE,
        amount: STANDARD_AMOUNT,
      },
    });
  };

  await withServer(createApp(transaction.pool, fetchImpl), async (url) => {
    const response = await fetch(`${url}/api/payments/verify/${REFERENCE}`, {
      headers: { Authorization: `Bearer ${tokenFor()}` },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, 'success');
    assert.equal(body.tier, 'standard');
  });

  assert.equal(requestUrl.url, `https://api.paystack.co/transaction/verify/${REFERENCE}`);
  assert.equal(requestUrl.options.headers.Authorization, `Bearer ${PAYSTACK_SECRET_KEY}`);
  assert.equal(transaction.user.tier, 'standard');
  const userUpdate = transaction.events.find(({ statement }) => /^UPDATE users/i.test(statement));
  assert.match(userUpdate.statement, /GREATEST\(COALESCE\(tier_expires_at,\s*NOW\(\)\),\s*NOW\(\)\)\s*\+\s*INTERVAL '6 months'/i);
});

test('successful founder verification clears the user tier expiration', async () => {
  const transaction = createTransactionPool(paymentRow({
    tier: 'founder',
    amount_kobo: 500000,
  }));
  const fetchImpl = async () => responseJson({
    status: true,
    data: {
      status: 'success',
      reference: REFERENCE,
      amount: 500000,
    },
  });

  await withServer(createApp(transaction.pool, fetchImpl), async (url) => {
    const response = await fetch(`${url}/api/payments/verify/${REFERENCE}`, {
      headers: { Authorization: `Bearer ${tokenFor()}` },
    });

    assert.equal(response.status, 200);
  });

  const userUpdate = transaction.events.find(({ statement }) => /^UPDATE users/i.test(statement));
  assert.match(userUpdate.statement, /WHEN \$1 = 'founder' THEN NULL/i);
  assert.deepEqual(userUpdate.values, ['founder', USER_ID]);
});

test('webhook rejects an invalid Paystack signature', async () => {
  const transaction = createTransactionPool();
  const body = JSON.stringify({ event: 'charge.success', data: {} });

  await withServer(createApp(transaction.pool), async (url) => {
    const response = await fetch(`${url}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': 'bad-signature',
      },
      body,
    });

    assert.equal(response.status, 401);
  });

  assert.equal(transaction.events.length, 0);
});

test('webhook processes duplicate charge.success deliveries idempotently', async () => {
  const transaction = createTransactionPool();
  const body = JSON.stringify({
    event: 'charge.success',
    data: {
      status: 'success',
      reference: REFERENCE,
      amount: STANDARD_AMOUNT,
    },
  });
  const signature = crypto
    .createHmac('sha512', PAYSTACK_WEBHOOK_SECRET)
    .update(body)
    .digest('hex');

  await withServer(createApp(transaction.pool), async (url) => {
    for (let delivery = 0; delivery < 2; delivery += 1) {
      const response = await fetch(`${url}/api/payments/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Paystack-Signature': signature,
        },
        body,
      });

      assert.equal(response.status, 200);
      assert.equal(await response.text(), 'OK');
    }
  });

  assert.equal(transaction.userUpdates, 1);
  assert.equal(transaction.payment.status, 'success');
});
