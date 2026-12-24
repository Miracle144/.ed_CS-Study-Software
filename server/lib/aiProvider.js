function createGeminiProvider({
  apiKey = process.env.AI_API_KEY,
  model = process.env.AI_MODEL || 'gemini-3.5-flash-lite',
  fetchImpl = global.fetch,
} = {}) {
  return {
    async generateReply({ systemPrompt, history, message }) {
      if (!apiKey) {
        throw new Error('AI_API_KEY must be configured to use the AI Tutor');
      }

      const contents = history.map(({ role, content }) => ({
        role: role === 'assistant' || role === 'model' ? 'model' : 'user',
        parts: [{ text: content }],
      }));
      contents.push({ role: 'user', parts: [{ text: message }] });

      const response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
          }),
        },
      );
      if (!response.ok) {
        throw new Error(`Gemini request failed with status ${response.status}`);
      }

      const result = await response.json();
      const reply = result.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || '')
        .join('')
        .trim();
      if (!reply) {
        throw new Error('Gemini returned no tutor response');
      }

      return reply;
    },
  };
}

module.exports = { createGeminiProvider };
