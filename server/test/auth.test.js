const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-auth-secret';
process.env.JWT_SECRET = JWT_SECRET;

const authRouter = require('../routes/auth');
const { requireAuth, requireRole } = require('../middleware/auth');

function createStore(initialUsers = []) {
  const users = [...initialUsers];
  const queries = [];

  async function query(sql, values) {
    queries.push({ sql, values });

    if (/SELECT[\s\S]+FROM users[\s\S]+WHERE LOWER\(email\) = \$1 OR LOWER\(username\) = \$2/i.test(sql)) {
      const [email, username] = values;
      const existing = users.find((user) => user.email === email || user.username === username);
      return { rows: existing ? [{ id: existing.id }] : [] };
    }

    if (/INSERT INTO users/i.test(sql)) {
      const [fullName, email, username, passwordHash] = values;
      const user = {
        id: `user-${users.length + 1}`,
        full_name: fullName,
        email,
        username,
        password_hash: passwordHash,
        role: 'student',
        tier: 'free',
        tier_expires_at: null,
        created_at: '2026-12-23T00:00:00.000Z',
        is_active: true,
      };
      users.push(user);
      return { rows: [user] };
    }

    if (/SELECT[\s\S]+FROM users[\s\S]+WHERE LOWER\(email\) = \$1 OR LOWER\(username\) = \$1/i.test(sql)) {
      const [identifier] = values;
      const user = users.find((entry) => entry.email === identifier || entry.username === identifier);
      return { rows: user ? [user] : [] };
    }

    if (/SELECT[\s\S]+FROM users[\s\S]+WHERE id = \$1/i.test(sql)) {
      const [id] = values;
      const user = users.find((entry) => entry.id === id);
      return { rows: user ? [user] : [] };
    }

    throw new Error(`Unexpected query: ${sql}`);
  }

  return { query, queries, users };
}

function createApp(store) {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter.createAuthRouter({ query: store.query }));
  app.get('/protected', requireAuth, (req, res) => res.json({ user: req.user }));
  app.get('/admin', requireAuth, requireRole('admin'), (_req, res) => res.json({ status: 'ok' }));
  return app;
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

async function postJson(baseUrl, route, body) {
  return fetch(`${baseUrl}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('registration validates required fields and rejects passwords shorter than eight characters', async () => {
  const store = createStore();
  const response = await withServer(createApp(store), (url) => postJson(url, '/api/auth/register', {
    full_name: 'Student Example',
    email: 'student@example.com',
    username: 'student',
    password: 'short',
  }));

  assert.equal(response.status, 400);
  assert.equal(store.queries.length, 0);
  assert.equal((await response.json()).error, 'Invalid request');
});

test('registration normalizes identifiers, hashes the password, and returns a safe user and token', async () => {
  const store = createStore();
  const response = await withServer(createApp(store), (url) => postJson(url, '/api/auth/register', {
    full_name: ' Student Example ',
    email: 'STUDENT@Example.com',
    username: 'Study_User',
    password: 'strong-pass-1',
  }));
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.deepEqual(body.user, {
    id: 'user-1',
    full_name: 'Student Example',
    email: 'student@example.com',
    username: 'study_user',
    role: 'student',
    tier: 'free',
    tier_expires_at: null,
    created_at: '2026-12-23T00:00:00.000Z',
  });
  assert.equal(Object.hasOwn(body.user, 'password_hash'), false);
  assert.equal(await bcrypt.compare('strong-pass-1', store.users[0].password_hash), true);
  assert.deepEqual(
    (({ sub, role, tier }) => ({ id: sub, role, tier }))(jwt.verify(body.token, JWT_SECRET)),
    { id: 'user-1', role: 'student', tier: 'free' },
  );
});

test('registration rejects an existing case-insensitive email or username', async () => {
  const store = createStore([{
    id: 'existing-user',
    email: 'student@example.com',
    username: 'study_user',
  }]);

  const response = await withServer(createApp(store), (url) => postJson(url, '/api/auth/register', {
    full_name: 'Another Student',
    email: 'STUDENT@example.com',
    username: 'another_student',
    password: 'strong-pass-2',
  }));

  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, 'Email or username already in use');
});

test('login accepts a case-insensitive username and returns no password hash', async () => {
  const passwordHash = await bcrypt.hash('strong-pass-3', 4);
  const store = createStore([{
    id: 'student-1',
    full_name: 'Student Example',
    email: 'student@example.com',
    username: 'study_user',
    password_hash: passwordHash,
    role: 'student',
    tier: 'standard',
    tier_expires_at: null,
    created_at: '2026-12-20T00:00:00.000Z',
    is_active: true,
  }]);

  const response = await withServer(createApp(store), (url) => postJson(url, '/api/auth/login', {
    identifier: 'STUDY_USER',
    password: 'strong-pass-3',
  }));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.user.username, 'study_user');
  assert.equal(body.user.tier, 'standard');
  assert.equal(Object.hasOwn(body.user, 'password_hash'), false);
});

test('login rejects inactive accounts and incorrect passwords with the same unauthorized response', async (t) => {
  const passwordHash = await bcrypt.hash('strong-pass-4', 4);
  const inactiveUser = {
    id: 'inactive-user',
    full_name: 'Inactive Student',
    email: 'inactive@example.com',
    username: 'inactive',
    password_hash: passwordHash,
    role: 'student',
    tier: 'free',
    tier_expires_at: null,
    created_at: '2026-12-20T00:00:00.000Z',
    is_active: false,
  };

  await t.test('inactive account', async () => {
    const store = createStore([inactiveUser]);
    const response = await withServer(createApp(store), (url) => postJson(url, '/api/auth/login', {
      identifier: 'inactive',
      password: 'strong-pass-4',
    }));

    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Invalid identifier or password');
  });

  await t.test('incorrect password', async () => {
    const store = createStore([{ ...inactiveUser, is_active: true }]);
    const response = await withServer(createApp(store), (url) => postJson(url, '/api/auth/login', {
      identifier: 'inactive',
      password: 'not-the-password',
    }));

    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Invalid identifier or password');
  });
});

test('me requires a valid bearer token and returns fresh user fields', async () => {
  const user = {
    id: 'student-2',
    full_name: 'Fresh Student',
    email: 'fresh@example.com',
    username: 'fresh_student',
    password_hash: 'must-not-be-returned',
    role: 'student',
    tier: 'founder',
    tier_expires_at: '2027-01-01T00:00:00.000Z',
    created_at: '2026-12-20T00:00:00.000Z',
    is_active: true,
  };
  const store = createStore([user]);

  await withServer(createApp(store), async (url) => {
    const missing = await fetch(`${url}/api/auth/me`);
    assert.equal(missing.status, 401);

    const token = jwt.sign({ role: 'student', tier: 'free' }, JWT_SECRET, { subject: user.id });
    const response = await fetch(`${url}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).user, {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      username: user.username,
      role: user.role,
      tier: user.tier,
      tier_expires_at: user.tier_expires_at,
      created_at: user.created_at,
    });
  });
});

test('auth middleware rejects invalid tokens and role middleware forbids disallowed roles', async () => {
  const store = createStore();
  await withServer(createApp(store), async (url) => {
    const invalid = await fetch(`${url}/protected`, {
      headers: { Authorization: 'Bearer not-a-valid-token' },
    });
    assert.equal(invalid.status, 401);

    const token = jwt.sign({ role: 'student', tier: 'free' }, JWT_SECRET, { subject: 'student-3' });
    const forbidden = await fetch(`${url}/admin`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { error: 'Forbidden' });
  });
});
