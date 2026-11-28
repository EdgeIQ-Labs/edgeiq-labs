/**
 * AI Forms Builder — List the current user's forms.
 * GET /api/forms/list?email=
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const BASE_URL = 'https://edgeiqlabs.com';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function stripHtml(value) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEmail(value) {
  const email = stripHtml(value).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (context.request.method !== 'GET') {
    return json({ error: 'GET required' }, 405);
  }

  const email = normalizeEmail(new URL(context.request.url).searchParams.get('email'));
  if (!email) {
    return json({ error: 'Valid email required' }, 400);
  }

  try {
    const kv = context.env.PULSE_KV;
    const ids = await kv.get(`forms:owner:${email}`, 'json');
    if (!Array.isArray(ids) || ids.length === 0) {
      return json({ forms: [] });
    }

    const forms = await Promise.all(ids.map(id => kv.get(`forms:form:${id}`, 'json')));
    const listed = forms
      .filter(form => form && form.id)
      .map(form => ({
        id: form.id,
        title: stripHtml(form.title),
        createdAt: form.createdAt || '',
        url: `${BASE_URL}/f/${form.id}`,
      }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    return json({ forms: listed });
  } catch (e) {
    return json({ error: 'Failed to list forms' }, 500);
  }
}
