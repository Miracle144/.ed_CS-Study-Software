const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const dotenv = require('dotenv');

test('loads the root Neon env file before the standard env file', async () => {
  const dbModulePath = require.resolve('../db');
  const originalConfig = dotenv.config;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  let configOptions;
  let pool;

  dotenv.config = (options) => {
    configOptions = options;
    process.env.DATABASE_URL = 'postgresql://tester:secret@ep-test.neon.tech/neondb';
    return { parsed: {} };
  };
  delete require.cache[dbModulePath];

  try {
    pool = require('../db');

    const root = path.resolve(__dirname, '..', '..');
    assert.deepEqual(configOptions.path, [
      path.join(root, '.env.local'),
      path.join(root, '.env'),
    ]);
  } finally {
    if (pool) await pool.end();
    dotenv.config = originalConfig;
    delete require.cache[dbModulePath];

    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  }
});
