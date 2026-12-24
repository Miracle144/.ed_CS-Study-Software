const pdfParse = require('pdf-parse');

function normalizeAndChunkText(text, chunkSize = 900, overlap = 150) {
  if (typeof text !== 'string' || !Number.isInteger(chunkSize) || !Number.isInteger(overlap)
      || chunkSize <= 0 || overlap < 0 || overlap >= chunkSize) {
    throw new TypeError('PDF text and valid chunk dimensions are required');
  }

  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return [];
  }

  const chunks = [];
  const step = chunkSize - overlap;
  for (let start = 0; start < normalized.length; start += step) {
    const chunk = normalized.slice(start, start + chunkSize).trim();
    if (chunk) {
      chunks.push(chunk);
    }
  }
  return chunks;
}

async function extractPdfChunks(buffer, parsePdf = pdfParse) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('A PDF buffer is required');
  }

  const parsed = await parsePdf(buffer);
  return normalizeAndChunkText(parsed.text);
}

module.exports = { extractPdfChunks, normalizeAndChunkText };
