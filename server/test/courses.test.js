const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-courses-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const COURSE_ID = '00000000-0000-4000-8000-000000000002';

process.env.JWT_SECRET = JWT_SECRET;

function createApp(pool) {
  const { createCoursesRouter } = require('../routes/courses');
  const app = express();
  app.use(express.json());
  app.use('/api/courses', createCoursesRouter({ getPool: () => pool }));
  return app;
}

function token() {
  return jwt.sign({ role: 'student', tier: 'free' }, JWT_SECRET, { subject: USER_ID });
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

function createQueryPool(query) {
  return {
    query,
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
}

function createWaitlistPool({ courseExists = true, initiallyWaiting = false } = {}) {
  let waiting = initiallyWaiting;
  const events = [];
  const client = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      events.push(statement);

      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) return { rows: [] };
      if (/FROM courses/i.test(statement)) {
        return { rows: courseExists ? [{ id: COURSE_ID, status: 'coming_soon' }] : [] };
      }
      if (/FROM course_waitlist/i.test(statement)) {
        return { rows: waiting ? [{ user_id: values[0] }] : [] };
      }
      if (/DELETE FROM course_waitlist/i.test(statement)) {
        waiting = false;
        return { rows: [{ user_id: values[0] }] };
      }
      if (/INSERT INTO course_waitlist/i.test(statement)) {
        waiting = true;
        return { rows: [{ user_id: values[0] }] };
      }

      throw new Error(`Unexpected query: ${statement}`);
    },
    release() {
      events.push('RELEASE');
    },
  };

  return {
    events,
    pool: {
      async query() {
        throw new Error('Unexpected pool query');
      },
      async connect() {
        return client;
      },
    },
  };
}

test('course listing requires authentication', async () => {
  const pool = createQueryPool(async () => ({ rows: [] }));

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/courses`);
    assert.equal(response.status, 401);
  });
});

test('course listing returns enrollment flags, visible counts, and requested order', async () => {
  let queryArgs;
  const pool = createQueryPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: COURSE_ID,
        code: 'COS 101',
        title: 'COS 101',
        status: 'active',
        sort_order: 1,
        is_enrolled: true,
        on_waitlist: false,
        resource_count: 3,
        video_count: 2,
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/courses`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.courses[0].is_enrolled, true);
    assert.equal(body.courses[0].on_waitlist, false);
    assert.equal(body.courses[0].resource_count, 3);
    assert.equal(body.courses[0].video_count, 2);
  });

  assert.match(queryArgs[0], /ORDER BY\s+c\.sort_order,\s*c\.code/i);
  assert.match(queryArgs[0], /is_verified\s*=\s*TRUE/i);
  assert.match(queryArgs[0], /is_published\s*=\s*TRUE/i);
  assert.deepEqual(queryArgs[1], [USER_ID]);
});

test('course details include curated videos but never return R2 object keys', async () => {
  const pool = createQueryPool(async (sql) => {
    if (/FROM courses/i.test(sql)) {
      return { rows: [{ id: COURSE_ID, code: 'COS 101', title: 'COS 101', status: 'active' }] };
    }
    if (/FROM resources/i.test(sql)) {
      return {
        rows: [{
          id: 'resource-1',
          title: 'Lecture notes',
          resource_type: 'notes',
          semester: 'first',
          academic_session: '2026/2027',
          r2_object_key: 'private/bucket/object-key',
        }],
      };
    }
    if (/FROM course_videos/i.test(sql)) {
      return { rows: [{ id: 'video-1', title: 'Introduction', video_url: 'https://video.example/watch' }] };
    }

    throw new Error(`Unexpected query: ${sql}`);
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/courses/COS%20101`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.course.code, 'COS 101');
    assert.equal(body.videos[0].title, 'Introduction');
    assert.equal(body.resources[0].title, 'Lecture notes');
    assert.equal(Object.hasOwn(body.resources[0], 'r2_object_key'), false);
  });
});

test('waitlist POST toggles membership for a coming-soon course', async () => {
  const { pool, events } = createWaitlistPool();

  await withServer(createApp(pool), async (url) => {
    const request = () => fetch(`${url}/api/courses/${COURSE_ID}/waitlist`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}` },
    });

    const joinResponse = await request();
    assert.equal(joinResponse.status, 200);
    assert.deepEqual(await joinResponse.json(), { on_waitlist: true });

    const leaveResponse = await request();
    assert.equal(leaveResponse.status, 200);
    assert.deepEqual(await leaveResponse.json(), { on_waitlist: false });
  });

  assert.equal(events.filter((event) => event === 'BEGIN').length, 2);
  assert.equal(events.filter((event) => event === 'COMMIT').length, 2);
  assert.equal(events.filter((event) => event === 'RELEASE').length, 2);
});

test('waitlist returns 404 for an unknown course', async () => {
  const { pool } = createWaitlistPool({ courseExists: false });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/courses/${COURSE_ID}/waitlist`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(response.status, 404);
  });
});
