/**
 * EdgeIQ Labs — Testimonial collection infrastructure
 *
 * GET  /api/testimonials?product=<slug>       approved quotes for public display
 * GET  /api/testimonials?review=<id>&token=<token>   signed internal review payload
 * POST /api/testimonials                      public submission OR signed approve/reject action
 *
 * Storage: PULSE_KV with testimonials: keys.
 * Signing secret: RESEND_API_KEY (domain-separated HMAC; raw key is never emitted).
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const INDEX_KEY = 'testimonials:index';
const ITEM_PREFIX = 'testimonials:item:';
const DEDUPE_PREFIX = 'testimonials:dedupe:';
const MAX_QUOTE = 600;
const MIN_QUOTE = 20;

const PRODUCT_SLUGS = new Set([
  'all', 'other', 'phishsim', 'compliance', 'compliance-shield', 'shieldfill',
  'shieldinvoice', 'shieldverify', 'shieldbuild', 'pulse', 'brandguard',
  'certwatch', 'sentinel', 'shadow-db', 'repo-scanner', 'cache-warmer',
  'license-audit', 'forms', 'vps', 'bots', 'game-hosting', 'web-hosting',
  'smb-essentials', 'smb-plus', 'fix-it', 'uptimeping', 'vendor-risk',
  'vendor-watch', 'rate-watch', 'dashboard-pro',
]);

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

function esc(value) {
  return String(value == null ? '' : value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clean(value, max = 200) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeEmail(value) {
  const email = clean(value, 254).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function normalizeProduct(value) {
  const slug = clean(value, 48).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
  return PRODUCT_SLUGS.has(slug) ? slug : 'other';
}

function base64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(env, message) {
  const secret = env.RESEND_API_KEY;
  if (!secret) throw new Error('Missing signing secret');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`edgeiq-testimonial-v1:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return base64url(new Uint8Array(signature));
}

async function verify(env, message, token) {
  if (!token) return false;
  try {
    return safeEqual(await sign(env, message), String(token));
  } catch (_) {
    return false;
  }
}

async function readIndex(kv) {
  const ids = await kv.get(INDEX_KEY, 'json').catch(() => null);
  return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
}

async function writeIndex(kv, ids) {
  await kv.put(INDEX_KEY, JSON.stringify([...new Set(ids)]));
}

async function readItem(kv, id) {
  return await kv.get(`${ITEM_PREFIX}${id}`, 'json').catch(() => null);
}

async function writeItem(kv, item) {
  await kv.put(`${ITEM_PREFIX}${item.id}`, JSON.stringify(item));
}

function publicItem(item) {
  return {
    id: item.id,
    name: item.name,
    role: item.role || '',
    company: item.company || '',
    quote: item.quote,
    rating: item.rating,
    product: item.product || 'other',
    createdAt: item.createdAt || '',
  };
}

function reviewLink(env, item, token) {
  const base = (env.PUBLIC_BASE_URL || 'https://edgeiqlabs.com').replace(/\/$/, '');
  return `${base}/testimonials/review/?id=${encodeURIComponent(item.id)}&token=${encodeURIComponent(token)}`;
}

function notificationHtml(env, item, reviewUrl) {
  return `<div style="font-family:Inter,system-ui,Arial,sans-serif;line-height:1.6;color:#e8eef7;background:#0b0f14;padding:24px;">
    <div style="max-width:620px;margin:auto;background:#121923;border:1px solid #233142;border-radius:14px;padding:28px;">
      <p style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#3dd9ff;margin:0 0 12px;">New testimonial submitted</p>
      <h1 style="font-size:20px;margin:0 0 18px;color:#e8eef7;">${esc(item.name)} · ${esc(item.product)}</h1>
      <p style="font-size:14px;color:#9fb0c7;margin:0 0 8px;"><strong style="color:#e8eef7;">Email:</strong> ${esc(item.email)}</p>
      <p style="font-size:14px;color:#9fb0c7;margin:0 0 8px;"><strong style="color:#e8eef7;">Role / company:</strong> ${esc(item.role || '-')} / ${esc(item.company || '-')}</p>
      <p style="font-size:14px;color:#9fb0c7;margin:0 0 18px;"><strong style="color:#e8eef7;">Rating:</strong> ${Number(item.rating)}/5</p>
      <blockquote style="background:#0b0f14;border-left:3px solid #3dd9ff;border-radius:0 8px 8px 0;padding:16px;margin:0 0 20px;font-size:14px;color:#e8eef7;white-space:pre-wrap;">${esc(item.quote)}</blockquote>
      <a href="${esc(reviewUrl)}" style="display:inline-block;background:#3dd9ff;color:#071018;font-weight:700;padding:12px 22px;border-radius:9px;text-decoration:none;">Review testimonial →</a>
      <p style="font-size:12px;color:#64748b;margin:18px 0 0;">Nothing is published until you approve it. The review link is signed and only works for this submission.</p>
    </div>
  </div>`;
}

async function notifySupport(env, item) {
  if (!env.RESEND_API_KEY) return false;
  const token = await sign(env, `review:${item.id}`);
  const reviewUrl = reviewLink(env, item, token);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'EdgeIQ Labs <support@edgeiqlabs.com>',
      to: ['support@edgeiqlabs.com'],
      reply_to: item.email,
      subject: `[Testimonial] ${item.product} — ${item.name}`,
      text: `New testimonial from ${item.name} (${item.email}) for ${item.product}:\n\n${item.quote}\n\nReview: ${reviewUrl}`,
      html: notificationHtml(env, item, reviewUrl),
    }),
  }).catch(() => null);
  return Boolean(res && res.ok);
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method;

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const kv = env && env.PULSE_KV;
  if (!kv) return json({ error: 'KV storage is not configured.' }, 503);
  if (!env.RESEND_API_KEY) return json({ error: 'Testimonials are not configured.' }, 503);

  const url = new URL(request.url);

  if (method === 'GET') {
    const reviewId = url.searchParams.get('review');
    if (reviewId) {
      const token = url.searchParams.get('token') || '';
      if (!(await verify(env, `review:${reviewId}`, token))) {
        return json({ error: 'Invalid review link.' }, 403);
      }
      const item = await readItem(kv, reviewId);
      if (!item) return json({ error: 'Testimonial not found.' }, 404);
      return json({
        item: { ...item, email: item.email || '' },
        tokens: {
          approve: await sign(env, `approve:${item.id}`),
          reject: await sign(env, `reject:${item.id}`),
        },
      });
    }

    const requestedProduct = normalizeProduct(url.searchParams.get('product') || 'all');
    const ids = await readIndex(kv);
    if (ids.length === 0) {
      return json({ testimonials: [] }, 200, { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' });
    }

    const items = await Promise.all(ids.map(id => readItem(kv, id)));
    const approved = items
      .filter(item => item && item.status === 'approved')
      .filter(item => requestedProduct === 'all' || item.product === requestedProduct)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 12)
      .map(publicItem);

    return json({ testimonials: approved }, 200, {
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
    });
  }

  if (method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ error: 'Invalid request.' }, 400);
  }

  // Signed moderation actions.
  if (body && typeof body.action === 'string') {
    const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : null;
    const id = clean(body.id, 80);
    if (!action || !id) return json({ error: 'Invalid action.' }, 400);
    if (!(await verify(env, `${action}:${id}`, body.token))) {
      return json({ error: 'Invalid action token.' }, 403);
    }

    const item = await readItem(kv, id);
    if (!item) return json({ error: 'Testimonial not found.' }, 404);

    item.status = action === 'approve' ? 'approved' : 'rejected';
    item.reviewedAt = new Date().toISOString();
    await writeItem(kv, item);

    return json({ ok: true, id, status: item.status });
  }

  // Honeypot: silent success for bots.
  if (body && body.website && String(body.website).trim()) {
    return json({ ok: true, id: null, duplicate: true });
  }

  const name = clean(body && body.name, 80);
  const quote = clean(body && body.quote, MAX_QUOTE);
  const role = clean(body && body.role, 100);
  const company = clean(body && body.company, 100);
  const email = normalizeEmail(body && body.email);
  const ratingRaw = Number(body && body.rating);
  const rating = Number.isInteger(ratingRaw) ? Math.min(5, Math.max(1, ratingRaw)) : 0;
  const product = normalizeProduct(body && body.product);
  const consent = Boolean(body && body.consent);

  if (name.length < 2) return json({ error: 'Enter your name.' }, 400);
  if (!email) return json({ error: 'Enter a valid email address.' }, 400);
  if (quote.length < MIN_QUOTE) return json({ error: `Quote must be at least ${MIN_QUOTE} characters.` }, 400);
  if (!rating) return json({ error: 'Choose a rating.' }, 400);
  if (!consent) return json({ error: 'Consent is required before publication.' }, 400);

  const dedupeKey = `${DEDUPE_PREFIX}${email}:${product}`;
  const existing = await kv.get(dedupeKey).catch(() => null);
  if (existing) return json({ ok: true, id: existing, duplicate: true });

  const now = new Date().toISOString();
  const item = {
    id: globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name,
    role,
    company,
    email,
    quote,
    rating,
    product,
    status: 'pending',
    consent: true,
    source: clean(body && body.source, 40) || 'widget',
    createdAt: now,
  };

  await writeItem(kv, item);
  await writeIndex(kv, [...(await readIndex(kv)), item.id]);
  await kv.put(dedupeKey, item.id, { expirationTtl: 60 * 60 * 24 * 30 }).catch(() => {});

  const notified = await notifySupport(env, item);

  return json({ ok: true, id: item.id, notified, message: 'Thanks — your testimonial was submitted for review.' });
}
