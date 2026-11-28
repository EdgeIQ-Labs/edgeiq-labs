/**
 * AI Forms Builder — Generate a form draft from a prompt.
 * POST /api/forms/generate { prompt, email? }
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const ALLOWED_TYPES = new Set([
  'text', 'email', 'textarea', 'select', 'radio',
  'checkbox', 'number', 'date', 'phone',
]);

const SYSTEM_PROMPT = `You generate form definitions for the EdgeIQ Labs AI Forms Builder.
Return ONLY a JSON object with exactly this shape:
{"title":"string 1-200 chars","description":"string","fields":[{"label":"string 1-120 chars","type":"text","placeholder":"string","required":true,"options":[]}]}
Rules:
- fields must be an array with 1 to 20 objects.
- type must be one of: text, email, textarea, select, radio, checkbox, number, date, phone.
- select and radio fields must have between 2 and 8 non-empty option strings. All other fields have options: [].
- required must be a boolean. placeholder must be a string.
- No HTML, markdown, comments, or prose. Do not wrap the JSON in code fences.`;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function stripHtml(value) {
  return String(value == null ? '' : value)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeFields(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null;
  const fields = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const label = stripHtml(raw.label);
    if (!label || label.length > 120) return null;
    const type = stripHtml(raw.type).toLowerCase();
    if (!ALLOWED_TYPES.has(type)) return null;
    const placeholder = stripHtml(raw.placeholder).slice(0, 200);
    const required = raw.required === true;
    let options = [];
    if (type === 'select' || type === 'radio') {
      if (!Array.isArray(raw.options)) return null;
      options = raw.options.map(stripHtml).filter(Boolean).slice(0, 8);
      if (options.length < 2) return null;
    }
    fields.push({
      id: `f${fields.length + 1}`,
      label,
      type,
      placeholder,
      required,
      options,
    });
  }
  return fields;
}

function normalizeForm(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const title = stripHtml(value.title);
  if (!title || title.length > 200) return null;
  const description = stripHtml(value.description).slice(0, 1000);
  const fields = normalizeFields(value.fields);
  if (!fields) return null;
  return { title, description, fields };
}

function parseModelJson(content) {
  const cleaned = String(content)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned);
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (context.request.method !== 'POST') {
    return json({ error: 'POST required' }, 405);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const prompt = stripHtml(body && body.prompt).slice(0, 4000);
  if (!prompt) {
    return json({ error: 'Prompt required' }, 400);
  }

  const { env } = context;
  const base = String(env.LLM_BASE_URL || '').replace(/\/+$/, '');
  if (!base || !env.LLM_API_KEY) {
    return json({ error: 'AI service not configured' }, 502);
  }

  let upstream;
  try {
    upstream = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL || 'qwen-3.7-plus',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      }),
    });
  } catch {
    return json({ error: 'AI service unavailable' }, 502);
  }

  if (!upstream.ok) {
    return json({ error: 'AI service unavailable' }, 502);
  }

  let data;
  try {
    data = await upstream.json();
  } catch {
    return json({ error: 'AI service returned invalid data' }, 502);
  }

  if (data && data.error) {
    return json({ error: 'AI service unavailable' }, 502);
  }

  const content = data && data.choices && data.choices[0]
    && data.choices[0].message && data.choices[0].message.content;
  if (typeof content !== 'string' || !content.trim()) {
    return json({ error: 'AI service returned no form' }, 502);
  }

  let parsed;
  try {
    parsed = parseModelJson(content);
  } catch {
    return json({ error: 'AI response could not be parsed' }, 422);
  }

  const form = normalizeForm(parsed);
  if (!form) {
    return json({ error: 'AI response did not match the form schema' }, 422);
  }

  return json({ form, source: 'ai' });
}
