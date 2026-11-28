/**
 * AI Forms Builder — Verify a Stripe Checkout session and activate entitlements.
 * GET /api/forms/verify?session_id=
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const PRICE_TO_PLAN = {
  'price_1UgodzRC1NZ20yDTzNbW8doZ': 'pro',
  'price_1UgodzRC1NZ20yDTobY43XFN': 'team',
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

function idOrNull(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof value.id === 'string') return value.id;
  return null;
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (context.request.method !== 'GET') {
    return json({ error: 'GET required' }, 405);
  }

  const sessionId = stripHtml(new URL(context.request.url).searchParams.get('session_id'));
  if (!sessionId) {
    return json({ error: 'session_id required' }, 400);
  }

  const { env } = context;
  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Stripe not configured' }, 500);
  }

  let response;
  try {
    const query = new URLSearchParams({ 'expand[]': 'line_items' }).toString();
    response = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}?${query}`,
      { headers: { 'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}` } }
    );
  } catch {
    return json({ error: 'Stripe lookup failed' }, 502);
  }

  if (!response.ok) {
    return json({ error: 'Stripe lookup failed' }, 502);
  }

  let session;
  try {
    session = await response.json();
  } catch {
    return json({ error: 'Stripe lookup failed' }, 502);
  }

  const email = normalizeEmail(
    (session.customer_details && session.customer_details.email) || session.customer_email
  );
  if (!email) {
    return json({ error: 'No customer email on session' }, 400);
  }

  const lineItems = session.line_items && Array.isArray(session.line_items.data)
    ? session.line_items.data
    : [];
  const priceId = lineItems.length && lineItems[0].price && lineItems[0].price.id;
  const plan = PRICE_TO_PLAN[priceId];
  if (!plan) {
    return json({ error: 'Unknown or missing price on session' }, 400);
  }

  const customer = {
    email,
    plan,
    status: 'active',
    stripeCustomerId: idOrNull(session.customer),
    subscriptionId: idOrNull(session.subscription),
    createdAt: new Date().toISOString(),
  };

  try {
    await env.PULSE_KV.put(`forms:customer:${email}`, JSON.stringify(customer));
    return json({ ok: true, email, plan });
  } catch {
    return json({ error: 'Failed to store entitlement' }, 500);
  }
}
