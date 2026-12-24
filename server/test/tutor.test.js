const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');

const JWT_SECRET = 'test-tutor-secret';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const COURSE_ID = '00000000-0000-4000-8000-000000000002';
const RESOURCE_ID = '00000000-0000-4000-8000-000000000003';

process.env.JWT_SECRET = JWT_SECRET;
delete process.env.TUTOR_DAILY_LIMIT;

function token(role = 'student') {
  return jwt.sign({ role, tier: 'free' }, JWT_SECRET, { subject: USER_ID });
}

function createApp(pool, aiProvider, logger) {
  const { createTutorRouter } = require('../routes/tutor');
  const app = express();
  app.use(express.json());
  app.use('/api/tutor', createTutorRouter({ getPool: () => pool, aiProvider, logger }));
  return app;
}

async function withServer(app, callback) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    return await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('chat searches course chunks, limits history, and returns cited sources and remaining quota', async () => {
  const queries = [];
  const pool = {
    async query(sql, args) {
      queries.push({ sql, args });
      if (/FROM courses/i.test(sql)) {
        return { rows: [{ id: COURSE_ID }] };
      }
      if (/INSERT INTO tutor_usage/i.test(sql)) {
        return { rows: [{ message_count: 3, usage_date: '2026-12-24' }] };
      }
      if (/FROM resource_chunks/i.test(sql)) {
        return {
          rows: [
            { resource_id: RESOURCE_ID, title: 'Lecture notes', content: 'Binary search divides a sorted collection.' },
          ],
        };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  let providerInput;
  const aiProvider = {
    async generateReply(input) {
      providerInput = input;
      return 'Binary search checks the middle item at each step.';
    },
  };
  const history = Array.from({ length: 8 }, (_, index) => ({
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `turn-${index}`,
  }));

  await withServer(createApp(pool, aiProvider), async (url) => {
    const response = await fetch(`${url}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        courseId: COURSE_ID,
        resourceId: RESOURCE_ID,
        message: 'Explain binary search',
        history,
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      reply: 'Binary search checks the middle item at each step.',
      sources: [{ resourceId: RESOURCE_ID, title: 'Lecture notes' }],
      remainingToday: 17,
    });
  });

  assert.equal(providerInput.history.length, 6);
  assert.deepEqual(providerInput.history[0], history[2]);
  assert.deepEqual(providerInput.history[5], history[7]);
  assert.equal(providerInput.message, 'Explain binary search');
  const search = queries.find(({ sql }) => /FROM resource_chunks/i.test(sql));
  assert.match(search.sql, /ts_rank/i);
  assert.match(search.sql, /plainto_tsquery\('english'/i);
  assert.match(search.sql, /resource\.is_verified\s*=\s*TRUE/i);
  assert.deepEqual(search.args, [COURSE_ID, 'Explain binary search', RESOURCE_ID]);
});

test('chat returns 429 when a student quota reservation reaches the daily limit', async () => {
  const originalLimit = process.env.TUTOR_DAILY_LIMIT;
  process.env.TUTOR_DAILY_LIMIT = '2';
  let providerCalls = 0;
  const pool = {
    async query(sql) {
      if (/FROM courses/i.test(sql)) return { rows: [{ id: COURSE_ID }] };
      if (/INSERT INTO tutor_usage/i.test(sql)) return { rows: [] };
      throw new Error('A limited request must not search chunks');
    },
  };
  const aiProvider = {
    async generateReply() {
      providerCalls += 1;
      return 'unexpected';
    },
  };

  try {
    await withServer(createApp(pool, aiProvider), async (url) => {
      const response = await fetch(`${url}/api/tutor/chat`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ courseId: COURSE_ID, message: 'Explain recursion' }),
      });

      assert.equal(response.status, 429);
      assert.match((await response.json()).error, /try again tomorrow/i);
    });
  } finally {
    if (originalLimit === undefined) delete process.env.TUTOR_DAILY_LIMIT;
    else process.env.TUTOR_DAILY_LIMIT = originalLimit;
  }
  assert.equal(providerCalls, 0);
});

test('GET /usage returns a persisted student count and requires authentication', async () => {
  const originalLimit = process.env.TUTOR_DAILY_LIMIT;
  process.env.TUTOR_DAILY_LIMIT = '20';
  const pool = {
    async query(sql, args) {
      assert.match(sql, /FROM tutor_usage/i);
      assert.deepEqual(args, [USER_ID]);
      return { rows: [{ message_count: 7 }] };
    },
  };

  try {
    await withServer(createApp(pool, {}), async (url) => {
      const response = await fetch(`${url}/api/tutor/usage`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { remainingToday: 13 });

      const unauthorized = await fetch(`${url}/api/tutor/usage`);
      assert.equal(unauthorized.status, 401);
    });
  } finally {
    if (originalLimit === undefined) delete process.env.TUTOR_DAILY_LIMIT;
    else process.env.TUTOR_DAILY_LIMIT = originalLimit;
  }
});

test('GET /usage returns a safe JSON error for invalid quota configuration', async () => {
  const originalLimit = process.env.TUTOR_DAILY_LIMIT;
  process.env.TUTOR_DAILY_LIMIT = 'not-a-number';

  try {
    await withServer(createApp(
      { async query() { throw new Error('Should validate first'); } },
      {},
      { error() {} },
    ), async (url) => {
      const response = await fetch(`${url}/api/tutor/usage`, {
        headers: { Authorization: `Bearer ${token()}` },
      });

      assert.equal(response.status, 500);
      assert.deepEqual(await response.json(), { error: 'AI Tutor usage is unavailable' });
    });
  } finally {
    if (originalLimit === undefined) delete process.env.TUTOR_DAILY_LIMIT;
    else process.env.TUTOR_DAILY_LIMIT = originalLimit;
  }
});

test('provider failures release the reserved student quota for the reservation date', async () => {
  const statements = [];
  const pool = {
    async query(sql, args) {
      statements.push({ sql, args });
      if (/FROM courses/i.test(sql)) return { rows: [{ id: COURSE_ID }] };
      if (/INSERT INTO tutor_usage/i.test(sql)) {
        return { rows: [{ message_count: 1, usage_date: '2026-12-24' }] };
      }
      if (/FROM resource_chunks/i.test(sql)) return { rows: [] };
      if (/UPDATE tutor_usage/i.test(sql)) return { rows: [] };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const aiProvider = { async generateReply() { throw new Error('provider offline'); } };
  const logger = { error() {} };

  await withServer(createApp(pool, aiProvider, logger), async (url) => {
    const response = await fetch(`${url}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ courseId: COURSE_ID, message: 'Explain recursion' }),
    });

    assert.equal(response.status, 502);
  });

  const release = statements.find(({ sql }) => /UPDATE tutor_usage/i.test(sql));
  assert.deepEqual(release.args, [USER_ID, '2026-12-24']);
});

test('selected-resource chat falls back to its earliest indexed chunks when search finds no match', async () => {
  const queries = [];
  const pool = {
    async query(sql) {
      queries.push(sql);
      if (/FROM courses/i.test(sql)) return { rows: [{ id: COURSE_ID }] };
      if (/INSERT INTO tutor_usage/i.test(sql)) {
        return { rows: [{ message_count: 1, usage_date: '2026-12-24' }] };
      }
      if (/plainto_tsquery/i.test(sql)) return { rows: [] };
      if (/FROM resource_chunks/i.test(sql)) {
        return { rows: [{ resource_id: RESOURCE_ID, title: 'Lecture notes', content: 'First pages of the PDF.' }] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  let prompt;
  const aiProvider = {
    async generateReply(input) {
      prompt = input.systemPrompt;
      return 'Here is the explanation.';
    },
  };

  await withServer(createApp(pool, aiProvider), async (url) => {
    const response = await fetch(`${url}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        courseId: COURSE_ID,
        resourceId: RESOURCE_ID,
        message: 'Explain an uncommon concept',
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).sources, [
      { resourceId: RESOURCE_ID, title: 'Lecture notes' },
    ]);
  });
  const chunkQueries = queries.filter((sql) => /FROM resource_chunks/i.test(sql));
  assert.equal(chunkQueries.length, 2);
  assert.match(chunkQueries[0], /ORDER BY ts_rank/i);
  assert.match(chunkQueries[1], /ORDER BY chunk\.chunk_index/i);
  assert.match(prompt, /First pages of the PDF/);
});

test('staff tutor requests bypass student usage limits', async () => {
  const queries = [];
  const pool = {
    async query(sql) {
      queries.push(sql);
      if (/FROM courses/i.test(sql)) return { rows: [{ id: COURSE_ID }] };
      if (/FROM resource_chunks/i.test(sql)) return { rows: [] };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const aiProvider = { async generateReply() { return 'Staff response'; } };

  await withServer(createApp(pool, aiProvider), async (url) => {
    const response = await fetch(`${url}/api/tutor/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ courseId: COURSE_ID, message: 'Explain this' }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).remainingToday, null);
  });
  assert.equal(queries.some((sql) => /tutor_usage/i.test(sql)), false);
});

test('main Express app mounts the authenticated tutor API', async () => {
  const { createApp: createMainApp } = require('../index');

  await withServer(createMainApp(), async (url) => {
    const response = await fetch(`${url}/api/tutor/usage`);
    assert.equal(response.status, 401);
  });
});

test('note summaries send the full note text to the provider and consume the shared quota', async () => {
  const statements = [];
  let providerInput;
  const pool = {
    async query(sql, args) {
      statements.push({ sql, args });
      if (/INSERT INTO tutor_usage/i.test(sql)) {
        return { rows: [{ message_count: 3, usage_date: '2026-12-24' }] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const aiProvider = {
    async generateReply(input) {
      providerInput = input;
      return 'Binary trees organize values hierarchically.';
    },
  };

  await withServer(createApp(pool, aiProvider), async (url) => {
    const response = await fetch(`${url}/api/tutor/summarize-note`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Binary trees',
        content: 'A binary tree has at most two children for each node.',
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      summary: 'Binary trees organize values hierarchically.',
      remainingToday: 17,
    });
  });

  assert.match(providerInput.systemPrompt, /summar/i);
  assert.match(providerInput.message, /Binary trees/);
  assert.match(providerInput.message, /at most two children/);
  assert.deepEqual(providerInput.history, []);
  assert.match(statements[0].sql, /INSERT INTO tutor_usage/i);
  assert.deepEqual(statements[0].args, [USER_ID, 20]);
});

test('note summaries require authentication and reject empty or oversized content', async () => {
  let queries = 0;
  const pool = {
    async query() {
      queries += 1;
      return { rows: [] };
    },
  };

  await withServer(createApp(pool, { async generateReply() { return 'summary'; } }), async (url) => {
    const missingAuth = await fetch(`${url}/api/tutor/summarize-note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Notes', content: 'Some notes.' }),
    });
    assert.equal(missingAuth.status, 401);

    for (const content of ['', 'x'.repeat(20001)]) {
      const response = await fetch(`${url}/api/tutor/summarize-note`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'Notes', content }),
      });
      assert.equal(response.status, 400);
    }
  });

  assert.equal(queries, 0);
});

test('note summaries return 429 without calling the provider when quota is exhausted', async () => {
  const originalLimit = process.env.TUTOR_DAILY_LIMIT;
  process.env.TUTOR_DAILY_LIMIT = '2';
  let providerCalls = 0;
  const pool = {
    async query(sql) {
      assert.match(sql, /INSERT INTO tutor_usage/i);
      return { rows: [] };
    },
  };

  try {
    await withServer(createApp(pool, {
      async generateReply() {
        providerCalls += 1;
        return 'unexpected';
      },
    }), async (url) => {
      const response = await fetch(`${url}/api/tutor/summarize-note`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'Notes', content: 'A complete note.' }),
      });

      assert.equal(response.status, 429);
      assert.match((await response.json()).error, /try again tomorrow/i);
    });
  } finally {
    if (originalLimit === undefined) delete process.env.TUTOR_DAILY_LIMIT;
    else process.env.TUTOR_DAILY_LIMIT = originalLimit;
  }

  assert.equal(providerCalls, 0);
});

test('note summary provider failures release quota and do not log note content', async () => {
  const statements = [];
  const logs = [];
  const pool = {
    async query(sql, args) {
      statements.push({ sql, args });
      if (/INSERT INTO tutor_usage/i.test(sql)) {
        return { rows: [{ message_count: 1, usage_date: '2026-12-24' }] };
      }
      if (/UPDATE tutor_usage/i.test(sql)) return { rows: [] };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };

  await withServer(createApp(pool, {
    async generateReply() { throw new Error('provider offline'); },
  }, {
    error(...args) { logs.push(args.join(' ')); },
  }), async (url) => {
    const response = await fetch(`${url}/api/tutor/summarize-note`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'Private title', content: 'Sensitive note content' }),
    });

    assert.equal(response.status, 502);
  });

  const release = statements.find(({ sql }) => /UPDATE tutor_usage/i.test(sql));
  assert.deepEqual(release.args, [USER_ID, '2026-12-24']);
  assert.equal(logs.join(' ').includes('Sensitive note content'), false);
});
