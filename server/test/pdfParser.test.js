const assert = require('node:assert/strict');
const test = require('node:test');
const { extractPdfChunks, normalizeAndChunkText } = require('../lib/pdfParser');

test('normalizes whitespace and creates overlapping chunks', () => {
  const chunks = normalizeAndChunkText('  alpha \n beta\tgamma delta ', 12, 4);

  assert.deepEqual(chunks, ['alpha beta g', 'ta gamma del', 'delta']);
});

test('extracts PDF text through the supplied parser', async () => {
  const buffer = Buffer.from('%PDF-test');
  let receivedBuffer;
  const chunks = await extractPdfChunks(buffer, async (input) => {
    receivedBuffer = input;
    return { text: '  Study  notes\nfor COS 101 ' };
  });

  assert.equal(receivedBuffer, buffer);
  assert.deepEqual(chunks, ['Study notes for COS 101']);
});
