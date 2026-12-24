const assert = require('node:assert/strict');
const test = require('node:test');
const { createGeminiProvider } = require('../lib/aiProvider');

test('Gemini REST provider uses the configured model and ends with a user turn', async () => {
  let request;
  const provider = createGeminiProvider({
    apiKey: 'server-only-test-key',
    model: 'gemini-3.5-flash-lite',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        async json() {
          return {
            candidates: [{
              content: { parts: [{ text: 'A grounded explanation.' }] },
            }],
          };
        },
      };
    },
  });

  const reply = await provider.generateReply({
    systemPrompt: 'Teach from the given excerpts.',
    history: [
      { role: 'user', content: 'Earlier question' },
      { role: 'assistant', content: 'Earlier response' },
    ],
    message: 'Explain this step by step.',
  });

  assert.equal(reply, 'A grounded explanation.');
  assert.match(request.url, /models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(request.options.headers['x-goog-api-key'], 'server-only-test-key');
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.contents.map(({ role }) => role), ['user', 'model', 'user']);
  assert.equal(body.contents.at(-1).parts[0].text, 'Explain this step by step.');
  assert.equal(body.systemInstruction.parts[0].text, 'Teach from the given excerpts.');
  for (const unsupported of [
    'temperature',
    'top_p',
    'top_k',
    'frequencyPenalty',
    'presencePenalty',
    'thinkingConfig',
  ]) {
    assert.equal(Object.hasOwn(body, unsupported), false);
  }
});
