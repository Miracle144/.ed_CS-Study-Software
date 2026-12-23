const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-resources-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const COURSE_ID = '00000000-0000-4000-8000-000000000002';
const RESOURCE_ID = '00000000-0000-4000-8000-000000000003';
const PDF_BYTES = Buffer.from('%PDF-1.7\nresource');

process.env.JWT_SECRET = JWT_SECRET;

function createApp(pool, r2 = {}) {
  const { createResourcesRouter } = require('../routes/resources');
  const app = express();
  app.use(express.json());
  app.use('/api/resources', createResourcesRouter({
    getPool: () => pool,
    r2,
    logger: { error() {} },
  }));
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

function uploadForm(overrides = {}, file = PDF_BYTES, filename = 'lecture notes.pdf', type = 'application/pdf') {
  const form = new FormData();
  const fields = {
    course_id: COURSE_ID,
    title: 'Lecture notes',
    resource_type: 'notes',
    academic_session: '2026/2027',
    semester: 'first',
    description: 'Week one notes',
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (file) form.set('file', new Blob([file], { type }), filename);
  return form;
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

test('resource upload requires an admin or content manager role', async () => {
  const pool = createPool(async () => {
    throw new Error('Unauthorized request must not query');
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}` },
      body: uploadForm(),
    });
    assert.equal(response.status, 403);
  });
});

test('resource upload stores the PDF and returns safe verified resource metadata', async () => {
  const queries = [];
  const pool = createPool(async (sql, args) => {
    queries.push({ sql, args });
    if (/SELECT code FROM courses/i.test(sql)) return { rows: [{ code: 'COS 101' }] };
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
        r2_object_key: 'COS-101/123-lecture-notes.pdf',
      }],
    };
  });
  let uploaded;
  const r2 = {
    async uploadPdf(args) { uploaded = args; },
  };

  await withServer(createApp(pool, r2), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token('content_manager')}` },
      body: uploadForm(),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.resource.is_verified, true);
    assert.equal(body.resource.is_published, true);
    assert.equal(Object.hasOwn(body.resource, 'r2_object_key'), false);
  });

  assert.match(uploaded.key, /^COS-101\/\d+-[0-9a-f-]+-lecture-notes\.pdf$/);
  assert.deepEqual(uploaded.body, PDF_BYTES);
  assert.equal(uploaded.contentType, 'application/pdf');
  assert.match(queries[1].sql, /INSERT INTO resources/i);
  assert.match(queries[1].sql, /is_verified/i);
  assert.match(queries[1].sql, /is_published/i);
  assert.equal(queries[1].args[1], USER_ID);
  assert.equal(queries[1].args[7], uploaded.key);
});

test('resource upload rejects missing or non-PDF files before storage access', async (t) => {
  for (const scenario of [
    { name: 'missing', file: null },
    { name: 'wrong MIME type', file: PDF_BYTES, type: 'text/plain' },
    { name: 'wrong PDF signature', file: Buffer.from('not a PDF'), type: 'application/pdf' },
  ]) {
    await t.test(scenario.name, async () => {
      let storageCalls = 0;
      const pool = createPool(async () => ({ rows: [] }));
      const r2 = {
        async uploadPdf() { storageCalls += 1; },
      };
      await withServer(createApp(pool, r2), async (url) => {
        const response = await fetch(`${url}/api/resources`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token('admin')}` },
          body: uploadForm({}, scenario.file, 'upload.pdf', scenario.type),
        });
        assert.equal(response.status, 400);
      });
      assert.equal(storageCalls, 0);
    });
  }
});

test('resource upload returns 413 when the PDF exceeds 25 MB', async () => {
  const pool = createPool(async () => ({ rows: [] }));
  await withServer(createApp(pool), async (url) => {
    const tooLarge = Buffer.alloc(25 * 1024 * 1024 + 1);
    tooLarge.write('%PDF-');
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token('admin')}` },
      body: uploadForm({}, tooLarge),
    });
    assert.equal(response.status, 413);
    assert.match((await response.json()).error, /25 MB/);
  });
});

test('duplicate resource metadata removes the uploaded R2 object and returns 409', async () => {
  const cleanupKeys = [];
  const pool = createPool(async (sql) => {
    if (/SELECT code FROM courses/i.test(sql)) return { rows: [{ code: 'COS 101' }] };
    const error = new Error('duplicate key');
    error.code = '23505';
    error.constraint = 'resources_duplicate_metadata_unique';
    throw error;
  });
  const r2 = {
    async uploadPdf() {},
    async deleteObject(key) { cleanupKeys.push(key); },
  };

  await withServer(createApp(pool, r2), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token('admin')}` },
      body: uploadForm(),
    });
    assert.equal(response.status, 409);
  });
  assert.equal(cleanupKeys.length, 1);
});

test('resource upload surfaces failed cleanup after a database insert error', async () => {
  const pool = createPool(async (sql) => {
    if (/SELECT code FROM courses/i.test(sql)) return { rows: [{ code: 'COS 101' }] };
    throw new Error('database unavailable');
  });
  const r2 = {
    async uploadPdf() {},
    async deleteObject() { throw new Error('cleanup unavailable'); },
  };

  await withServer(createApp(pool, r2), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token('admin')}` },
      body: uploadForm(),
    });
    assert.equal(response.status, 500);
    assert.match((await response.json()).error, /cleanup failed/i);
  });
});

test('R2 upload failures return an explicit server error', async () => {
  const pool = createPool(async (sql) => (
    /SELECT code FROM courses/i.test(sql) ? { rows: [{ code: 'COS 101' }] } : { rows: [] }
  ));
  const r2 = {
    async uploadPdf() { throw new Error('storage offline'); },
  };

  await withServer(createApp(pool, r2), async (url) => {
    const response = await fetch(`${url}/api/resources`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token('admin')}` },
      body: uploadForm(),
    });
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /upload/i);
  });
});

test('file URL endpoint signs only authenticated visible resources', async () => {
  const pool = createPool(async (sql) => (
    /SELECT\s+r2_object_key\s+FROM resources/i.test(sql)
      ? { rows: [{ r2_object_key: 'private/COS-101/lecture.pdf' }] }
      : { rows: [] }
  ));
  const signedKeys = [];
  const r2 = {
    async createDownloadUrl(key, expiresIn) {
      signedKeys.push({ key, expiresIn });
      return 'https://storage.example/signed.pdf';
    },
  };

  await withServer(createApp(pool, r2), async (url) => {
    const response = await fetch(`${url}/api/resources/${RESOURCE_ID}/file`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { url: 'https://storage.example/signed.pdf' });
  });
  assert.deepEqual(signedKeys, [{ key: 'private/COS-101/lecture.pdf', expiresIn: 900 }]);
});

test('file URL endpoint returns 404 for unpublished or missing resources', async () => {
  const pool = createPool(async () => ({ rows: [] }));
  await withServer(createApp(pool, {}), async (url) => {
    const response = await fetch(`${url}/api/resources/${RESOURCE_ID}/file`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(response.status, 404);
  });
});

test('file URL endpoint requires authentication', async () => {
  await withServer(createApp(createPool(async () => ({ rows: [] }))), async (url) => {
    const response = await fetch(`${url}/api/resources/${RESOURCE_ID}/file`);
    assert.equal(response.status, 401);
  });
});

test('file URL endpoint returns a safe error when signing fails', async () => {
  const pool = createPool(async () => ({ rows: [{ r2_object_key: 'private/key.pdf' }] }));
  const r2 = {
    async createDownloadUrl() { throw new Error('storage unavailable'); },
  };
  await withServer(createApp(pool, r2), async (url) => {
    const response = await fetch(`${url}/api/resources/${RESOURCE_ID}/file`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'Resource request failed' });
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
