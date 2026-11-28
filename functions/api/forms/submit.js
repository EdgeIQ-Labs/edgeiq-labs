/**
 * AI Forms Builder — Submit answers to a hosted form.
 * POST /api/forms/submit { id, answers }
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEmail(value) {
  const email = stripHtml(value).toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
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

function cleanAnswers(fields, rawAnswers) {
  const source = rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)
    ? rawAnswers
    : {};
  const answers = {};

  for (const field of fields) {
    const raw = source[field.id];

    if (field.type === 'checkbox') {
      const checked = raw === true || raw === 'true' || raw === 'on' || raw === '1';
      if (field.required && !checked) {
        return { error: `Required field missing: ${field.label}` };
      }
      answers[field.id] = checked;
      continue;
    }

    let value = raw == null || typeof raw === 'object' ? '' : String(raw);
    value = stripHtml(value).slice(0, 2000);

    if (field.required && !value.trim()) {
      return { error: `Required field missing: ${field.label}` };
    }
    if (value) {
      if (field.type === 'email' && !EMAIL_RE.test(value)) {
        return { error: `Invalid email: ${field.label}` };
      }
      if (field.type === 'number' && Number.isNaN(Number(value))) {
        return { error: `Invalid number: ${field.label}` };
      }
      if ((field.type === 'select' || field.type === 'radio')
          && Array.isArray(field.options) && field.options.length
          && !field.options.includes(value)) {
        return { error: `Invalid option: ${field.label}` };
      }
    }
    answers[field.id] = value;
  }

  return { answers };
}

function makePreview(fields, answers) {
  const first = fields.find(f => f.type !== 'checkbox' && answers[f.id]);
  if (first) return String(answers[first.id]).slice(0, 100);
  const checked = fields
    .filter(f => f.type === 'checkbox' && answers[f.id])
    .map(f => f.label)
    .join(', ');
  return checked.slice(0, 100) || 'New submission';
}

async function notifyOwner(env, form, fields, answers, submissionId) {
  if (!env.RESEND_API_KEY) return false;
  try {
    const lines = fields.map(field => {
      const value = field.type === 'checkbox'
        ? (answers[field.id] ? 'Yes' : 'No')
        : (answers[field.id] || '—');
      return `${field.label}: ${value}`;
    });
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.RESEND_FROM || 'forms@edgeiqlabs.com',
        to: [form.ownerEmail],
        subject: `New submission: ${form.title} (${submissionId})`,
        text: `You received a new response for ${form.title}.\n\n${lines.join('\n')}\n\nView submissions: https://edgeiqlabs.com/forms/`,
      }),
    });
    if (!res.ok) {
      console.error(`Forms: Resend notification failed (${res.status})`);
      return false;
    }
    return true;
  } catch (e) {
    console.error(`Forms: Resend notification failed (${e && e.message ? e.message : 'unknown error'})`);
    return false;
  }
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

  const id = stripHtml(body && body.id);
  if (!/^[a-f0-9]{12}$/i.test(id)) {
    return json({ error: 'Form not found' }, 404);
  }

  try {
    const kv = context.env.PULSE_KV;
    const form = await kv.get(`forms:form:${id}`, 'json');
    if (!form || form.id !== id) {
      return json({ error: 'Form not found' }, 404);
    }

    const fields = Array.isArray(form.fields) ? form.fields : [];
    const cleaned = cleanAnswers(fields, body.answers);
    if (cleaned.error) {
      return json({ error: cleaned.error }, 400);
    }

    const ownerEmail = normalizeEmail(form.ownerEmail);
    if (!ownerEmail) {
      return json({ error: 'Form owner invalid' }, 500);
    }

    const plan = await readPlan(kv, ownerEmail);
    const usageKey = `forms:usagesub:${ownerEmail}:${monthKey()}`;
    const used = await readCount(kv, usageKey);
    if (plan === 'free' && used >= 100) {
      return json({ error: 'Free limit reached', upgradeUrl: '/forms/#pricing' }, 402);
    }

    const submissionId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const submittedAt = new Date().toISOString();
    const record = {
      id: submissionId,
      formId: id,
      answers: cleaned.answers,
      submittedAt,
    };

    const indexKey = `forms:subs:${id}`;
    const storedIndex = await kv.get(indexKey, 'json');
    const index = Array.isArray(storedIndex) ? storedIndex : [];

    await kv.put(`forms:sub:${id}:${submissionId}`, JSON.stringify(record));
    await kv.put(indexKey, JSON.stringify([
      {
        id: submissionId,
        submittedAt,
        preview: makePreview(fields, cleaned.answers),
      },
      ...index,
    ].slice(0, 100)));
    await kv.put(usageKey, String(used + 1));

    const notified = await notifyOwner(context.env, form, fields, cleaned.answers, submissionId);

    return json({ ok: true, submissionId, notified });
  } catch (e) {
    return json({ error: 'Failed to submit form' }, 500);
  }
}
