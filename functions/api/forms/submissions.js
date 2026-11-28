/**
 * AI Forms Builder — Owner-only submission viewer.
 * GET /api/forms/submissions?id=&email=
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  return EMAIL_RE.test(email) ? email : null;
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (context.request.method !== 'GET') {
    return json({ error: 'GET required' }, 405);
  }

  const params = new URL(context.request.url).searchParams;
  const id = stripHtml(params.get('id'));
  const email = normalizeEmail(params.get('email'));
  if (!/^[a-f0-9]{12}$/i.test(id) || !email) {
    return json({ error: 'id and valid email required' }, 400);
  }

  try {
    const kv = context.env.PULSE_KV;
    const form = await kv.get(`forms:form:${id}`, 'json');
    if (!form || form.id !== id || normalizeEmail(form.ownerEmail) !== email) {
      return json({ error: 'Form not found' }, 404);
    }

    const index = await kv.get(`forms:subs:${id}`, 'json');
    if (!Array.isArray(index) || index.length === 0) {
      return json({ submissions: [] });
    }

    const submissions = await Promise.all(index.map(async entry => {
      if (!entry || typeof entry.id !== 'string') return null;
      const stored = await kv.get(`forms:sub:${id}:${entry.id}`, 'json').catch(() => null);
      if (stored && stored.answers) {
        return {
          id: stored.id || entry.id,
          submittedAt: stored.submittedAt || entry.submittedAt || '',
          answers: stored.answers,
          preview: entry.preview || '',
        };
      }
      return {
        id: entry.id,
        submittedAt: entry.submittedAt || '',
        preview: entry.preview || '',
        answers: {},
      };
    }));

    return json({
      submissions: submissions
        .filter(Boolean)
        .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt))),
    });
  } catch (e) {
    return json({ error: 'Failed to load submissions' }, 500);
  }
}
