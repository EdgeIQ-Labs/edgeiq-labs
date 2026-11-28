/**
 * AI Forms Builder — Save a form.
 * POST /api/forms/save { email, title, description, fields }
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const BASE_URL = 'https://edgeiqlabs.com';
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

function normalizeEmail(value) {
  const email = stripHtml(value).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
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

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

async function readCount(kv, key) {
  const n = parseInt((await kv.get(key)) || '0', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function readPlan(kv, email) {
  const customer = await kv.get(`forms:customer:${email}`, 'json');
  if (customer && customer.status === 'active'
      && (customer.plan === 'pro' || customer.plan === 'team')) {
    return customer.plan;
  }
  return 'free';
}

function limitReached() {
  return json({ error: 'Free limit reached', upgradeUrl: '/forms/#pricing' }, 402);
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

  const email = normalizeEmail(body && body.email);
  if (!email) {
    return json({ error: 'Valid email required' }, 400);
  }

  const title = stripHtml(body.title);
  const description = stripHtml(body.description).slice(0, 1000);
  const fields = normalizeFields(body.fields);
  if (!title || title.length > 200 || !fields) {
    return json({ error: 'Invalid form' }, 400);
  }

  try {
    const kv = context.env.PULSE_KV;
    const plan = await readPlan(kv, email);
    const usageKey = `forms:usageform:${email}:${monthKey()}`;
    const used = await readCount(kv, usageKey);
    if (plan === 'free' && used >= 3) {
      return limitReached();
    }

    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const createdAt = new Date().toISOString();
    const form = {
      id,
      ownerEmail: email,
      title,
      description,
      fields,
      createdAt,
      status: 'active',
    };

    const ownerKey = `forms:owner:${email}`;
    const ownerIndex = await kv.get(ownerKey, 'json');
    const ids = Array.isArray(ownerIndex) ? ownerIndex.filter(x => typeof x === 'string') : [];

    await kv.put(`forms:form:${id}`, JSON.stringify(form));
    await kv.put(ownerKey, JSON.stringify([id, ...ids]));
    await kv.put(usageKey, String(used + 1));

    return json({ id, url: `${BASE_URL}/f/${id}` });
  } catch (e) {
    return json({ error: 'Failed to save form' }, 500);
  }
}
