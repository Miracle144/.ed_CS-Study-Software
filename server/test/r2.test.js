const assert = require('node:assert/strict');
const test = require('node:test');
const { createDownloadUrl } = require('../lib/r2');

test('signed download URLs request attachment disposition only when asked', async () => {
  const originalEnv = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
  };
  process.env.R2_ACCOUNT_ID = 'test-account';
  process.env.R2_ACCESS_KEY_ID = 'test-access-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
  process.env.R2_BUCKET_NAME = 'test-bucket';

  try {
    const inlineUrl = new URL(await createDownloadUrl('COS-101/lecture.pdf'));
    const downloadUrl = new URL(await createDownloadUrl(
      'COS-101/lecture.pdf',
      900,
      { download: true },
    ));

    assert.equal(inlineUrl.searchParams.has('response-content-disposition'), false);
    assert.equal(downloadUrl.searchParams.get('response-content-disposition'), 'attachment');
  } finally {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
