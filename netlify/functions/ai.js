// Netlify Function: AI tutor and syllabus import.
// Provider: set AI_PROVIDER to "gemini" or "anthropic". If unset, Gemini is used when only GEMINI_KEY exists.
const J = (c, b) => ({ statusCode: c, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

async function askAnthropic(system, parts, max) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Server is missing ANTHROPIC_API_KEY');
  const content = parts.map(p => p.text !== undefined ? { type: 'text', text: p.text }
    : p.mime === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: p.mime, data: p.data } }
    : { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: max, system, messages: [{ role: 'user', content }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || 'AI request failed');
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}

async function askGemini(system, parts, max) {
  const key = (process.env.GEMINI_KEY || process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('Server is missing GEMINI_KEY');
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: parts.map(p => p.text !== undefined ? { text: p.text } : { inlineData: { mimeType: p.mime, data: p.data } }) }],
      generationConfig: { maxOutputTokens: max * 3 } // Gemini counts its thinking tokens in this limit
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || 'AI request failed');
  const c = j.candidates && j.candidates[0];
  return ((c && c.content && c.content.parts) || []).map(p => p.text || '').join('');
}

exports.handler = async (ev) => {
  if (ev.httpMethod !== 'POST') return J(405, { error: 'Use POST' });

  // Only signed-in users may call the AI (checked against Supabase).
  if (process.env.SUPABASE_URL) {
    const base = process.env.SUPABASE_URL.trim().replace(/\/(rest|auth)\/v1.*$/, '').replace(/\/+$/, '');
    const tok = (ev.headers.authorization || '').replace(/^Bearer /i, '');
    if (!tok) return J(401, { error: 'No sign-in token reached the server. Hard-refresh the page and sign in again.' });
    const u = await fetch(base + '/auth/v1/user', {
      headers: { Authorization: 'Bearer ' + tok, apikey: (process.env.SUPABASE_ANON_KEY || '').trim() }
    });
    if (!u.ok) {
      const d = await u.text().catch(() => '');
      return J(401, { error: 'Sign-in check failed (' + u.status + '): ' + d.slice(0, 150) });
    }
  }

  let b;
  try { b = JSON.parse(ev.body || '{}'); } catch { return J(400, { error: 'Bad request' }); }
  const lib = String(b.lib || '').slice(0, 8000);
  let parts, system, max = 1200;

  if (b.mode === 'syllabus') {
    const t = String(b.type || ''), data = String(b.b64 || '');
    if (!data || data.length > 5.5e6) return J(413, { error: 'File is empty or larger than 4 MB' });
    system = 'You turn university syllabi into study chapters. Reply with JSON only.';
    const ask = 'Group the topics in this syllabus into chapters or units and map each chapter to the formula ids below that it needs. Use only ids from this list and skip chapters with no matching formula. Reply with JSON only, like [{"t":"Chapter name","ids":["id1","id2"]}].\nFormulas:\n' + lib;
    if (t === 'application/pdf' || /^image\/(png|jpeg|webp|gif)$/.test(t)) parts = [{ mime: t, data }, { text: ask }];
    else parts = [{ text: 'Syllabus text:\n' + Buffer.from(data, 'base64').toString('utf8').slice(0, 20000) + '\n\n' + ask }];
    max = 2000;
  } else {
    system = 'You are a patient engineering tutor inside a formula app. Use plain text, short numbered steps, units on every number, and end with a one-line sanity check.';
    parts = [{ text: 'Formulas in the app: ' + lib + '\nTask: ' + String(b.task || '').slice(0, 200) + '\nStudent input: ' + String(b.q || '').slice(0, 2000) }];
  }

  let text;
  try {
    // Provider: AI_PROVIDER if set, otherwise Gemini when only a Gemini key exists.
    const hasGemini = !!(process.env.GEMINI_KEY || process.env.GEMINI_API_KEY);
    const provider = (process.env.AI_PROVIDER || (hasGemini && !process.env.ANTHROPIC_API_KEY ? 'gemini' : 'anthropic')).toLowerCase();
    text = provider === 'gemini' ? await askGemini(system, parts, max) : await askAnthropic(system, parts, max);
  } catch (e) { return J(502, { error: e.message }); }

  if (b.mode === 'syllabus') {
    try {
      const valid = new Set(lib.split('\n').map(l => l.split(':')[0].trim()));
      const arr = JSON.parse(text.match(/\[[\s\S]*\]/)[0]);
      const chapters = arr.filter(c => c && typeof c.t === 'string')
        .map(c => ({ t: c.t.slice(0, 80), ids: (c.ids || []).filter(i => valid.has(i)) }))
        .filter(c => c.ids.length).slice(0, 30);
      if (!chapters.length) return J(422, { error: 'No chapters matched the formulas in this app' });
      return J(200, { chapters });
    } catch { return J(422, { error: 'Could not read the AI answer. Try again.' }); }
  }
  return J(200, { text });
};
