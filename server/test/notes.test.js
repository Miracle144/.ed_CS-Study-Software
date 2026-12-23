const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-notes-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const COURSE_ID = '00000000-0000-4000-8000-000000000003';
const RESOURCE_ID = '00000000-0000-4000-8000-000000000004';
const NOTE_ID = '00000000-0000-4000-8000-000000000005';

process.env.JWT_SECRET = JWT_SECRET;

function createApp(pool) {
  const { createNotesRouter } = require('../routes/notes');
  const app = express();
  app.use(express.json());
  app.use('/api/notes', createNotesRouter({ getPool: () => pool }));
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

function createPool(query) {
  return {
    query,
    async connect() {
      throw new Error('Unexpected transaction connection');
    },
  };
}

test('note search is owner-scoped and supports course and text filters', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: NOTE_ID,
        user_id: USER_ID,
        course_id: COURSE_ID,
        resource_id: RESOURCE_ID,
        title: 'Revision',
        content: 'Binary trees',
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(
      `${url}/api/notes?course_id=${COURSE_ID}&q=tree`,
      { headers: { Authorization: `Bearer ${token()}` } },
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.notes[0].resource_id, RESOURCE_ID);
  });

  assert.match(queryArgs[0], /WHERE\s+user_id\s*=\s*\$1/i);
  assert.match(queryArgs[0], /course_id\s*=\s*\$2/i);
  assert.match(queryArgs[0], /title\s+ILIKE\s+\$3/i);
  assert.match(queryArgs[0], /content\s+ILIKE\s+\$3/i);
  assert.deepEqual(queryArgs[1], [USER_ID, COURSE_ID, '%tree%']);
});

test('note creation records optional course and resource associations', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return {
      rows: [{
        id: NOTE_ID,
        user_id: USER_ID,
        course_id: COURSE_ID,
        resource_id: RESOURCE_ID,
        title: 'Revision',
        content: 'Binary trees',
      }],
    };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/notes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Revision',
        content: 'Binary trees',
        course_id: COURSE_ID,
        resource_id: RESOURCE_ID,
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.note.id, NOTE_ID);
    assert.equal(body.note.course_id, COURSE_ID);
    assert.equal(body.note.resource_id, RESOURCE_ID);
  });

  assert.match(queryArgs[0], /INSERT INTO notes/i);
  assert.deepEqual(queryArgs[1], [USER_ID, COURSE_ID, RESOURCE_ID, 'Revision', 'Binary trees']);
});

test('note update is restricted to the current user and returns 404 for another owner', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return { rows: [] };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/notes/${NOTE_ID}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'Changed' }),
    });
    assert.equal(response.status, 404);
  });

  assert.match(queryArgs[0], /WHERE\s+id\s*=\s*\$2\s+AND\s+user_id\s*=\s*\$3/i);
  assert.deepEqual(queryArgs[1], ['Changed', NOTE_ID, USER_ID]);
});

test('note deletion is owner-scoped and returns 204 on success', async () => {
  let queryArgs;
  const pool = createPool(async (...args) => {
    queryArgs = args;
    return { rows: [{ id: NOTE_ID }] };
  });

  await withServer(createApp(pool), async (url) => {
    const response = await fetch(`${url}/api/notes/${NOTE_ID}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(response.status, 204);
  });

  assert.match(queryArgs[0], /DELETE FROM notes/i);
  assert.match(queryArgs[0], /WHERE\s+id\s*=\s*\$1\s+AND\s+user_id\s*=\s*\$2/i);
  assert.deepEqual(queryArgs[1], [NOTE_ID, USER_ID]);
});

test('invalid note IDs and empty patches return 400 without database queries', async () => {
  let queries = 0;
  const pool = createPool(async () => {
    queries += 1;
    return { rows: [] };
  });

  await withServer(createApp(pool), async (url) => {
    const invalidId = await fetch(`${url}/api/notes/not-a-uuid`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token()}` },
    });
    assert.equal(invalidId.status, 400);

    const emptyPatch = await fetch(`${url}/api/notes/${NOTE_ID}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(emptyPatch.status, 400);
    assert.equal(queries, 0);
  });
});
