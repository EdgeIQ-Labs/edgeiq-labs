/**
 * AI Forms Builder — Stripe Checkout redirect.
 * GET /api/forms/checkout?plan=pro|team&email=
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const BASE_URL = 'https://edgeiqlabs.com';
const PRICE_IDS = {
  pro: 'price_1UgodzRC1NZ20yDTzNbW8doZ',
  team: 'price_1UgodzRC1NZ20yDTobY43XFN',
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

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (context.request.method !== 'GET') {
    return json({ error: 'GET required' }, 405);
  }

  const params = new URL(context.request.url).searchParams;
  const plan = stripHtml(params.get('plan')).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(PRICE_IDS, plan)) {
    return json({ error: 'Invalid plan' }, 400);
  }
  const email = normalizeEmail(params.get('email'));
  if (!email) {
    return json({ error: 'Valid email required' }, 400);
  }

  const { env } = context;
  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Stripe not configured' }, 500);
  }

  const body = new URLSearchParams();
  body.append('mode', 'subscription');
  body.append('line_items[0][price]', PRICE_IDS[plan]);
  body.append('line_items[0][quantity]', '1');
  body.append('client_reference_id', email);
  body.append('customer_email', email);
  body.append('metadata[service]', 'forms');
  body.append('metadata[plan]', plan);
  body.append('subscription_data[metadata][service]', 'forms');
  body.append('success_url', `${BASE_URL}/forms/?upgraded=true&session_id={CHECKOUT_SESSION_ID}`);
  body.append('cancel_url', `${BASE_URL}/forms/`);
  body.append('allow_promotion_codes', 'true');
  body.append('payment_method_options[card][request_three_d_secure]', 'any');

  try {
    const session = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!session.ok) {
      return json({ error: 'Stripe checkout session failed' }, 502);
    }

    const data = await session.json();
    if (!data || !data.url) {
      return json({ error: 'Stripe checkout session has no URL' }, 502);
    }

    return Response.redirect(data.url, 302);
  } catch (e) {
    return json({ error: 'Stripe checkout session failed' }, 502);
  }
}
