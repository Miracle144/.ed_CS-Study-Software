const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-announcements-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const COURSE_ID = '00000000-0000-4000-8000-000000000002';
const ANNOUNCEMENT_ID = '00000000-0000-4000-8000-000000000003';

process.env.JWT_SECRET = JWT_SECRET;

function createApp(pool) {
  const { createAnnouncementsRouter } = require('../routes/announcements');
  const app = express();
  app.use(express.json());
  app.use('/api/announcements', createAnnouncementsRouter({ getPool: () => pool }));
  return app;
}

function token(role = 'student') {
  return jwt.sign({ role, tier: 'free' }, JWT_SECRET, { subject: USER_ID });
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

function createPool(query) {
  return {
    query,
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
}

test('announcement feed includes global/course items and current-user read state', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: ANNOUNCEMENT_ID,
        course_id: COURSE_ID,
        title: 'Schedule update',
        body: 'The lab moved to Friday.',
        published_at: '2026-12-23T00:00:00.000Z',
        is_read: true,
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/announcements`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.announcements[0].is_read, true);
  });

  assert.match(queryArgs[0], /announcement\.course_id/i);
  assert.match(queryArgs[0], /notification_reads/i);
  assert.match(queryArgs[0], /published_at\s+IS\s+NOT\s+NULL/i);
  assert.deepEqual(queryArgs[1], [USER_ID]);
});

test('marking an available announcement read is idempotent', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return { rows: [{ available: true }] };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/announcements/${ANNOUNCEMENT_ID}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}` },
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { is_read: true });
  });

  assert.match(queryArgs[0], /INSERT INTO notification_reads/i);
  assert.match(queryArgs[0], /ON CONFLICT/i);
  assert.deepEqual(queryArgs[1], [USER_ID, ANNOUNCEMENT_ID]);
});

test('marking an unavailable announcement read returns 404', async () => {
  const pool = createPool(async () => ({ rows: [{ available: false }] }));

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/announcements/${ANNOUNCEMENT_ID}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(response.status, 404);
  });
});

test('announcement creation is restricted to admin and content manager roles', async () => {
  const pool = createPool(async () => {
    throw new Error('Unauthorized request must not query');
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/announcements`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'Schedule update', body: 'Friday lab.' }),
    });
    assert.equal(response.status, 403);
  });
});

test('announcement creation publishes immediately and accepts course scope', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: ANNOUNCEMENT_ID,
        created_by: USER_ID,
        course_id: COURSE_ID,
        title: 'Schedule update',
        body: 'The lab moved to Friday.',
        published_at: '2026-12-23T00:00:00.000Z',
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/announcements`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token('content_manager')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Schedule update',
        body: 'The lab moved to Friday.',
        course_id: COURSE_ID,
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.announcement.course_id, COURSE_ID);
    assert.ok(body.announcement.published_at);
  });

  assert.match(queryArgs[0], /INSERT INTO announcements/i);
  assert.deepEqual(queryArgs[1], [
    USER_ID,
    COURSE_ID,
    'Schedule update',
    'The lab moved to Friday.',
  ]);
});
