const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');

test('GET /api/health responds with an ok status', async () => {
  const { app } = require('../index');
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('OPTIONS preflight allows the configured frontend origin and credentials', async () => {
  const originalFrontendUrl = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = ' https://ed-cs-study-software.onrender.com/ ';
  const { createApp } = require('../index');
  const server = http.createServer(createApp());

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/auth/register`,
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://ed-cs-study-software.onrender.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type,authorization',
        },
      },
    );

    assert.equal(response.status, 204);
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      'https://ed-cs-study-software.onrender.com',
    );
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
    assert.equal(
      response.headers.get('access-control-allow-methods'),
      'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    );
    assert.equal(
      response.headers.get('access-control-allow-headers'),
      'Content-Type,Authorization',
    );
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });

    if (originalFrontendUrl === undefined) {
      delete process.env.FRONTEND_URL;
    } else {
      process.env.FRONTEND_URL = originalFrontendUrl;
    }
  }
});

test('schema defines the requested tables, account constraints, and course seeds', () => {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const tables = [
    'users',
    'founder_audit_log',
    'payments',
    'courses',
    'enrollments',
    'resources',
    'course_videos',
    'notes',
    'announcements',
    'notification_reads',
    'resource_activity',
    'course_waitlist',
  ];

  for (const table of tables) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`, 'i'));
  }

  assert.match(schema, /role\s+IN\s*\('student',\s*'content_manager',\s*'admin'\)/i);
  assert.match(schema, /tier\s+IN\s*\('free',\s*'standard',\s*'founder'\)/i);
  assert.match(schema, /tier_expires_at\s+TIMESTAMPTZ\s*,/i);
  assert.match(schema, /full_name\s+TEXT\s+NOT NULL/i);
  assert.match(schema, /username\s+TEXT\s+NOT NULL/i);
  assert.match(schema, /is_active\s+BOOLEAN\s+NOT NULL\s+DEFAULT TRUE/i);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique\s+ON users \(LOWER\(email\)\)/i);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_unique\s+ON users \(LOWER\(username\)\)/i);
  const auditTable = schema.match(/CREATE TABLE IF NOT EXISTS founder_audit_log \([\s\S]+?\n\);/i)?.[0];
  assert.ok(auditTable, 'founder_audit_log table is defined');
  assert.match(auditTable, /user_id\s+UUID\s+NOT NULL\s+REFERENCES users\(id\)/i);
  assert.match(auditTable, /granted_by\s+UUID\s+NOT NULL\s+REFERENCES users\(id\)/i);
  assert.match(auditTable, /payment_ref\s+TEXT/i);
  assert.match(auditTable, /notes\s+TEXT/i);
  const paymentsTable = schema.match(/CREATE TABLE IF NOT EXISTS payments \([\s\S]+?\n\);/i)?.[0];
  assert.ok(paymentsTable, 'payments table is defined');
  assert.match(paymentsTable, /user_id\s+UUID\s+NOT NULL\s+REFERENCES users\(id\)/i);
  assert.match(paymentsTable, /reference\s+TEXT\s+UNIQUE\s+NOT NULL/i);
  assert.match(paymentsTable, /tier\s+TEXT\s+NOT NULL\s+CHECK \(tier IN \('standard', 'founder'\)\)/i);
  assert.match(paymentsTable, /amount_kobo\s+INTEGER\s+NOT NULL/i);
  assert.match(paymentsTable, /status\s+TEXT\s+NOT NULL\s+CHECK \(status IN \('pending', 'success', 'failed'\)\)/i);
  assert.match(paymentsTable, /paystack_response\s+JSONB/i);
  assert.match(paymentsTable, /paid_at\s+TIMESTAMPTZ/i);

  const coursesTable = schema.match(/CREATE TABLE IF NOT EXISTS courses \([\s\S]+?\n\);/i)?.[0];
  assert.ok(coursesTable, 'courses table is defined');
  assert.match(coursesTable, /sort_order\s+INTEGER\s+NOT NULL/i);

  const resourcesTable = schema.match(/CREATE TABLE IF NOT EXISTS resources \([\s\S]+?\n\);/i)?.[0];
  assert.ok(resourcesTable, 'resources table is defined');
  assert.match(resourcesTable, /academic_session\s+TEXT\s+NOT NULL/i);
  assert.match(resourcesTable, /semester\s+TEXT\s+NOT NULL/i);
  assert.match(resourcesTable, /r2_object_key\s+TEXT\s+NOT NULL/i);
  assert.match(resourcesTable, /is_verified\s+BOOLEAN\s+NOT NULL\s+DEFAULT FALSE/i);
  assert.match(resourcesTable, /is_published\s+BOOLEAN\s+NOT NULL\s+DEFAULT FALSE/i);
  assert.match(
    schema,
    /CREATE UNIQUE INDEX IF NOT EXISTS resources_duplicate_metadata_unique\s+ON resources \(course_id, title, academic_session, resource_type\)/i,
  );

  const notesTable = schema.match(/CREATE TABLE IF NOT EXISTS notes \([\s\S]+?\n\);/i)?.[0];
  assert.ok(notesTable, 'notes table is defined');
  assert.match(notesTable, /course_id\s+UUID\s+REFERENCES courses\(id\) ON DELETE SET NULL/i);
  assert.match(notesTable, /resource_id\s+UUID\s+REFERENCES resources\(id\) ON DELETE SET NULL/i);

  const announcementsTable = schema.match(/CREATE TABLE IF NOT EXISTS announcements \([\s\S]+?\n\);/i)?.[0];
  assert.ok(announcementsTable, 'announcements table is defined');
  assert.match(announcementsTable, /course_id\s+UUID\s+REFERENCES courses\(id\) ON DELETE SET NULL/i);

  for (const code of ['COS 101', 'COS 103', 'STA 111', 'MTH 101', 'PHY 101', 'PHY 107']) {
    assert.ok(schema.includes(code), `missing seeded course ${code}`);
  }
  assert.match(schema, /PHY 101[^;]*active/is);
  assert.match(schema, /PHY 107[^;]*coming_soon/is);
});

test('schema and additive migration define AI Tutor chunks, search index, and daily usage', () => {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const migration = fs.readFileSync(
    path.join(__dirname, '..', 'db', 'migrations', '20261224_ai_tutor.sql'),
    'utf8',
  );

  for (const sql of [schema, migration]) {
    assert.match(sql, /CREATE TABLE IF NOT EXISTS resource_chunks\b/i);
    assert.match(sql, /resource_id\s+UUID\s+NOT NULL\s+REFERENCES resources\(id\)\s+ON DELETE CASCADE/i);
    assert.match(sql, /course_id\s+UUID\s+NOT NULL\s+REFERENCES courses\(id\)\s+ON DELETE CASCADE/i);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS resource_chunks_content_fts_idx[\s\S]+?USING GIN\s*\(to_tsvector\('english',\s*content\)\)/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS tutor_usage\b/i);
    assert.match(sql, /UNIQUE\s*\(user_id,\s*usage_date\)/i);
  }
});
