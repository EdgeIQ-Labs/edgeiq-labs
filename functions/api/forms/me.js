/**
 * AI Forms Builder — Entitlement/usage summary.
 * GET /api/forms/me?email=
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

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
    const plan = await readPlan(kv, email);
    const suffix = `${email}:${monthKey()}`;
    const formsUsed = await readCount(kv, `forms:usageform:${suffix}`);
    const subsUsed = await readCount(kv, `forms:usagesub:${suffix}`);
    const isPaid = plan !== 'free';

    return json({
      email,
      plan,
      formsUsed,
      formsLimit: isPaid ? 10000 : 3,
      subsUsed,
      subsLimit: isPaid ? 10000 : 100,
      isPro: isPaid,
    });
  } catch (e) {
    return json({ error: 'Failed to read usage' }, 500);
  }
}
