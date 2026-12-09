// Vercel serverless function: secure Gemini proxy. The API key never reaches the browser.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'GEMINI_API_KEY not set' });
  const { image, goal = 'Portrait', level = 'Beginner' } = req.body || {};
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image || '');
  if (!m) return res.status(400).json({ error: 'Invalid image' });
  const prompt = `You are an expert photography coach. Analyze this photo for a ${level} photographer whose goal is ${goal} photography. Respond ONLY with JSON: {"score": integer 0-100, "pose": string, "lighting": string, "composition": string, "bars": [pose score, lighting score, composition score, each 0-100], "tips": [3 to 5 short practical strings], "pro": one professional tip string}. Be specific to what is visible. If no person is visible, say so in "pose".`;
  try {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });
    if (!r.ok) throw new Error('Gemini ' + r.status);
    const j = await r.json();
    const o = JSON.parse(j.candidates[0].content.parts[0].text);
    const n = v => Math.max(0, Math.min(100, Math.round(+v) || 0));
    if (!o.pose || !o.lighting || !o.composition || !Array.isArray(o.tips)) throw new Error('Bad response');
    const bars = (o.bars || []).slice(0, 3).map(n);
    while (bars.length < 3) bars.push(n(o.score));
    res.json({ score: n(o.score), pose: String(o.pose), lighting: String(o.lighting), composition: String(o.composition), bars, tips: o.tips.slice(0, 5).map(String), pro: String(o.pro || '') });
  } catch (e) {
    res.status(502).json({ error: 'Analysis failed' });
  }
};
