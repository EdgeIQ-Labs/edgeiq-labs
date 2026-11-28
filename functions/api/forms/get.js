/**
 * AI Forms Builder — Public form definition.
 * GET /api/forms/get?id=
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const ALLOWED_TYPES = new Set([
  'text', 'email', 'textarea', 'select', 'radio',
  'checkbox', 'number', 'date', 'phone',
]);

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
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return [];
  return value.map((raw, i) => {
    const type = stripHtml(raw && raw.type).toLowerCase();
    const options = type === 'select' || type === 'radio' && Array.isArray(raw && raw.options)
      ? raw.options.map(stripHtml).filter(Boolean).slice(0, 8)
      : [];
    return {
      id: `f${i + 1}`,
      label: stripHtml(raw && raw.label).slice(0, 120),
      type: ALLOWED_TYPES.has(type) ? type : 'text',
      placeholder: stripHtml(raw && raw.placeholder).slice(0, 200),
      required: !!(raw && raw.required === true),
      options,
    };
  });
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (context.request.method !== 'GET') {
    return json({ error: 'GET required' }, 405);
  }

  const id = stripHtml(new URL(context.request.url).searchParams.get('id'));
  if (!/^[a-f0-9]{12}$/i.test(id)) {
    return json({ error: 'Form not found' }, 404);
  }

  try {
    const stored = await context.env.PULSE_KV.get(`forms:form:${id}`, 'json');
    if (!stored || stored.id !== id) {
      return json({ error: 'Form not found' }, 404);
    }

    // Public projection: never expose owner email, answers, or internal metadata.
    const form = {
      id: stored.id,
      title: stripHtml(stored.title),
      description: stripHtml(stored.description),
      fields: normalizeFields(stored.fields),
      createdAt: stored.createdAt || '',
      status: stored.status || 'active',
    };

    return json({ form });
  } catch (e) {
    return json({ error: 'Failed to load form' }, 500);
  }
}
