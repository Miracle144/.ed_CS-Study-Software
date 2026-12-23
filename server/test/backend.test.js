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

  for (const code of ['COS 101', 'COS 103', 'STA 111', 'MTH 101', 'PHY 101', 'PHY 107']) {
    assert.ok(schema.includes(code), `missing seeded course ${code}`);
  }
  assert.match(schema, /PHY 101[^;]*active/is);
  assert.match(schema, /PHY 107[^;]*coming_soon/is);
});
