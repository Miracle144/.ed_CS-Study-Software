const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-resources-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const COURSE_ID = '00000000-0000-4000-8000-000000000002';
const RESOURCE_ID = '00000000-0000-4000-8000-000000000003';

process.env.JWT_SECRET = JWT_SECRET;

function createApp(pool) {
  const { createResourcesRouter } = require('../routes/resources');
  const app = express();
  app.use(express.json());
  app.use('/api/resources', createResourcesRouter({ getPool: () => pool }));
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

function resourcePayload(overrides = {}) {
  return {
    course_id: COURSE_ID,
    title: 'Lecture notes',
    resource_type: 'notes',
    academic_session: '2026/2027',
    semester: 'first',
    r2_object_key: 'private/course/lecture.pdf',
    description: 'Week one notes',
    ...overrides,
  };
}

function createPool(query) {
  return {
    query,
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
}

test('resource search requires authentication', async () => {
  await withServer(createApp(createPool(async () => ({ rows: [] }))), async (url) => {
    const response = await fetch(`${url}/api/resources`);
    assert.equal(response.status, 401);
  });
});

test('resource search applies validated filters and returns visible metadata only', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: RESOURCE_ID,
        course_id: COURSE_ID,
        title: 'Lecture notes',
        resource_type: 'notes',
        semester: 'first',
        academic_session: '2026/2027',
        r2_object_key: 'private/course/lecture.pdf',
        is_verified: true,
        is_published: true,
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(
      `${url}/api/resources?course_id=${COURSE_ID}&resource_type=notes&semester=first&academic_session=2026%2F2027&q=lecture`,
      { headers: { Authorization: `Bearer ${token()}` } },
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.resources[0].title, 'Lecture notes');
    assert.equal(Object.hasOwn(body.resources[0], 'r2_object_key'), false);
  });

  assert.match(queryArgs[0], /is_verified\s*=\s*TRUE/i);
  assert.match(queryArgs[0], /is_published\s*=\s*TRUE/i);
  assert.match(queryArgs[0], /title\s+ILIKE/i);
  assert.deepEqual(queryArgs[1], [
    COURSE_ID,
    'notes',
    'first',
    '2026/2027',
    '%lecture%',
  ]);
});

test('resource creation requires an admin or content manager role', async () => {
  const pool = createPool(async () => {
    throw new Error('Unauthorized request must not query');
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resourcePayload()),
    });
    assert.equal(response.status, 403);
  });
});

test('resource creation publishes verified resources and hides the R2 object key', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: RESOURCE_ID,
        course_id: COURSE_ID,
        title: 'Lecture notes',
        resource_type: 'notes',
        academic_session: '2026/2027',
        semester: 'first',
        is_verified: true,
        is_published: true,
        r2_object_key: 'private/course/lecture.pdf',
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token('content_manager')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resourcePayload()),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.resource.is_verified, true);
    assert.equal(body.resource.is_published, true);
    assert.equal(Object.hasOwn(body.resource, 'r2_object_key'), false);
  });

  assert.match(queryArgs[0], /INSERT INTO resources/i);
  assert.match(queryArgs[0], /is_verified/i);
  assert.match(queryArgs[0], /is_published/i);
  assert.equal(queryArgs[1][1], USER_ID);
  assert.equal(queryArgs[1][7], 'private/course/lecture.pdf');
});

test('duplicate resource metadata returns 409', async () => {
  const pool = createPool(async () => {
    const error = new Error('duplicate key');
    error.code = '23505';
    error.constraint = 'resources_duplicate_metadata_unique';
    throw error;
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resourcePayload()),
    });
    assert.equal(response.status, 409);
  });
});

test('resource activity accepts only the supported activity types', async () => {
  let queries = 0;
  const pool = createPool(async () => {
    queries += 1;
    return { rows: [] };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/resources/${RESOURCE_ID}/activity`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ activity_type: 'shared' }),
    });
    assert.equal(response.status, 400);
    assert.equal(queries, 0);
  });
});

test('resource activity records an opened event only for a visible resource', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: 'activity-1',
        user_id: USER_ID,
        resource_id: RESOURCE_ID,
        activity_type: 'opened',
        created_at: '2026-12-23T00:00:00.000Z',
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/resources/${RESOURCE_ID}/activity`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ activity_type: 'opened' }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).activity.activity_type, 'opened');
  });

  assert.match(queryArgs[0], /INSERT INTO resource_activity/i);
  assert.match(queryArgs[0], /is_verified\s*=\s*TRUE/i);
  assert.match(queryArgs[0], /is_published\s*=\s*TRUE/i);
  assert.deepEqual(queryArgs[1], [USER_ID, RESOURCE_ID, 'opened']);
});
