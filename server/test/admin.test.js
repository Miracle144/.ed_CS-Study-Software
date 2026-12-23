const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-admin-secret';
process.env.JWT_SECRET = JWT_SECRET;

const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const TARGET_ID = '00000000-0000-4000-8000-000000000002';

function createApp(pool) {
  const { createAdminRouter } = require('../routes/admin');
  const app = express();

  app.use(express.json());
  app.use('/api/admin', createAdminRouter({ getPool: () => pool }));
  return app;
}

function tokenFor(role, id = ADMIN_ID) {
  return jwt.sign({ role, tier: 'free' }, JWT_SECRET, { subject: id });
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

function getWithToken(url, route, token) {
  return fetch(`${url}${route}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

function createQueryPool(query) {
  return {
    query,
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
}

function createTransactionPool(targetUser) {
  const events = [];
  const auditLog = {
    id: 'audit-1',
    user_id: TARGET_ID,
    granted_by: ADMIN_ID,
    payment_ref: 'payment-123',
    notes: 'Payment verified',
    created_at: '2026-12-23T00:00:00.000Z',
  };
  const client = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      events.push({ statement, values });

      if (statement === 'BEGIN' || statement === 'COMMIT' || statement === 'ROLLBACK') {
        return { rows: [] };
      }

      if (/^SELECT[\s\S]+FROM users[\s\S]+FOR UPDATE$/i.test(statement)) {
        return { rows: targetUser ? [targetUser] : [] };
      }

      if (/^UPDATE users/i.test(statement)) {
        return {
          rows: [{
            ...targetUser,
            tier: 'founder',
            tier_expires_at: null,
            updated_at: '2026-12-23T00:00:00.000Z',
          }],
        };
      }

      if (/^INSERT INTO founder_audit_log/i.test(statement)) {
        return { rows: [auditLog] };
      }

      throw new Error(`Unexpected transaction query: ${statement}`);
    },
    release() {
      events.push({ statement: 'RELEASE', values: [] });
    },
  };

  return {
    events,
    auditLog,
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

function transactionSteps(events) {
  return events.map(({ statement }) => {
    if (statement === 'CONNECT' || statement === 'BEGIN' || statement === 'COMMIT'
        || statement === 'ROLLBACK' || statement === 'RELEASE') {
      return statement;
    }

    if (/^SELECT/i.test(statement)) return 'SELECT';
    if (/^UPDATE users/i.test(statement)) return 'UPDATE users';
    if (/^INSERT INTO founder_audit_log/i.test(statement)) return 'INSERT audit';
    return statement;
  });
}

function targetUser(tier = 'standard') {
  return {
    id: TARGET_ID,
    full_name: 'Student Example',
    email: 'student@example.com',
    username: 'student',
    role: 'student',
    tier,
    tier_expires_at: '2027-01-01T00:00:00.000Z',
    is_active: true,
    created_at: '2026-12-20T00:00:00.000Z',
  };
}

test('admin endpoints return 401 without authentication', async () => {
  const pool = createQueryPool(async () => ({ rows: [] }));

  await withServer(createApp(pool), async (url) => {
    const response = await getWithToken(url, '/api/admin/users?q=student');
    assert.equal(response.status, 401);
  });
});

test('admin endpoints return 403 for authenticated non-admin users', async () => {
  const pool = createQueryPool(async () => ({ rows: [] }));

  await withServer(createApp(pool), async (url) => {
    const response = await getWithToken(url, '/api/admin/users', tokenFor('student'));
    assert.equal(response.status, 403);
  });
});

test('user search uses case-insensitive username/email matching and returns safe summaries', async () => {
  const row = {
    ...targetUser(),
    password_hash: 'must-not-be-returned',
  };
  let queryArgs;
  const pool = createQueryPool(async (...args) => {
    queryArgs = args;
    return { rows: [row] };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await getWithToken(url, '/api/admin/users?q=Student', tokenFor('admin'));
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body.users, [{
      id: TARGET_ID,
      full_name: 'Student Example',
      email: 'student@example.com',
      username: 'student',
      role: 'student',
      tier: 'standard',
      tier_expires_at: '2027-01-01T00:00:00.000Z',
      is_active: true,
      created_at: '2026-12-20T00:00:00.000Z',
    }]);
  });

  assert.match(queryArgs[0], /username\s+ILIKE\s+\$1/i);
  assert.match(queryArgs[0], /email\s+ILIKE\s+\$1/i);
  assert.match(queryArgs[0], /LIMIT 20/i);
  assert.deepEqual(queryArgs[1], ['%Student%']);
});

test('founder confirmation updates and audits the user in one committed transaction', async () => {
  const transaction = createTransactionPool(targetUser());

  await withServer(createApp(transaction.pool), async (url) => {
    const response = await fetch(`${url}/api/admin/founders/confirm`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_id: TARGET_ID,
        payment_ref: 'payment-123',
        notes: 'Payment verified',
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.user.id, TARGET_ID);
    assert.equal(body.user.tier, 'founder');
    assert.equal(body.user.tier_expires_at, null);
    assert.deepEqual(body.audit_log, transaction.auditLog);
  });

  assert.deepEqual(transactionSteps(transaction.events), [
    'CONNECT',
    'BEGIN',
    'SELECT',
    'UPDATE users',
    'INSERT audit',
    'COMMIT',
    'RELEASE',
  ]);
  const update = transaction.events.find(({ statement }) => /^UPDATE users/i.test(statement));
  assert.match(update.statement, /WHERE id = \$1/i);
  assert.deepEqual(update.values, [TARGET_ID]);
  const auditInsert = transaction.events.find(({ statement }) => /^INSERT INTO founder_audit_log/i.test(statement));
  assert.deepEqual(auditInsert.values, [TARGET_ID, ADMIN_ID, 'payment-123', 'Payment verified']);
});

test('founder confirmation rolls back and returns 404 when the user does not exist', async () => {
  const transaction = createTransactionPool(null);

  await withServer(createApp(transaction.pool), async (url) => {
    const response = await fetch(`${url}/api/admin/founders/confirm`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user_id: TARGET_ID }),
    });

    assert.equal(response.status, 404);
  });

  assert.deepEqual(
    transactionSteps(transaction.events),
    ['CONNECT', 'BEGIN', 'SELECT', 'ROLLBACK', 'RELEASE'],
  );
});

test('founder confirmation rolls back and returns 409 when the user is already a founder', async () => {
  const transaction = createTransactionPool(targetUser('founder'));

  await withServer(createApp(transaction.pool), async (url) => {
    const response = await fetch(`${url}/api/admin/founders/confirm`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user_id: TARGET_ID }),
    });

    assert.equal(response.status, 409);
  });

  assert.deepEqual(
    transactionSteps(transaction.events),
    ['CONNECT', 'BEGIN', 'SELECT', 'ROLLBACK', 'RELEASE'],
  );
});

test('founder confirmation validates the user ID before opening a transaction', async () => {
  const transaction = createTransactionPool(targetUser());

  await withServer(createApp(transaction.pool), async (url) => {
    const response = await fetch(`${url}/api/admin/founders/confirm`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user_id: 'not-a-uuid' }),
    });

    assert.equal(response.status, 400);
  });

  assert.deepEqual(transaction.events, []);
});

test('founder audit returns recent entries with target and granting admin usernames', async () => {
  let queryArgs;
  const auditEntry = {
    id: 'audit-2',
    user_id: TARGET_ID,
    granted_by: ADMIN_ID,
    payment_ref: 'payment-456',
    notes: null,
    created_at: '2026-12-23T00:00:00.000Z',
    user_full_name: 'Student Example',
    user_username: 'student',
    user_email: 'student@example.com',
    admin_username: 'administrator',
  };
  const pool = createQueryPool(async (...args) => {
    queryArgs = args;
    return { rows: [auditEntry] };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await getWithToken(
      url,
      '/api/admin/founders/audit',
      tokenFor('admin'),
    );

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).audit_log, [auditEntry]);
  });

  assert.match(queryArgs[0], /JOIN users target_user/i);
  assert.match(queryArgs[0], /JOIN users admin_user/i);
  assert.match(queryArgs[0], /ORDER BY .*created_at DESC/i);
  assert.deepEqual(queryArgs[1], [50]);
});
