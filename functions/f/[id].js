/**
 * AI Forms Builder — Public hosted form page.
 * GET /f/<id>
 * Self-contained dark page. All user-supplied strings are rendered with
 * createElement/textContent on the client; no innerHTML is used anywhere.
 */

const ALLOWED_TYPES = new Set([
  'text', 'email', 'textarea', 'select', 'radio',
  'checkbox', 'number', 'date', 'phone',
]);

function stripHtml(value) {
  return String(value == null ? '' : value)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function normalizeFields(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return [];
  return value.map((raw, i) => {
    const type = stripHtml(raw && raw.type).toLowerCase();
    const options = (type === 'select' || type === 'radio') && Array.isArray(raw && raw.options)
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

function notFoundPage() {
  return html(`<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Form not found — EdgeIQ Labs</title>
<style>
html{color-scheme:dark}body{margin:0;background:#0b1015;color:#e8f0f5;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh}
.box{max-width:520px;text-align:center;padding:32px;background:#111a22;border:1px solid #243443;border-radius:16px}
h1{font-size:1.4rem;margin:0 0 12px}p{color:#93a7b5;line-height:1.6;margin:0}
a{color:#3dd9ff;text-decoration:none}
</style>
</head>
<body><div class="box"><h1>Form not found</h1><p>This form link is invalid or has been removed. <a href="https://edgeiqlabs.com/forms/">Build your own form</a>.</p></div></body>
</html>`, 404);
}

function formPage(form) {
  const title = stripHtml(form.title) || 'Untitled form';
  const description = stripHtml(form.description);
  const payload = safeJson({
    id: form.id,
    title,
    description,
    fields: normalizeFields(form.fields),
  });

  return html(`<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Submit a response to ${escapeHtml(title)}.">
<meta name="form-title" content="${escapeHtml(title)}">
<title>${escapeHtml(title)} — EdgeIQ Forms</title>
<style>
html{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0b1015;color:#e8f0f5;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.5}
.wrap{max-width:680px;margin:0 auto;padding:48px 20px 72px}
.card{background:#111a22;border:1px solid #243443;border-radius:16px;padding:28px;box-shadow:0 20px 50px rgba(0,0,0,.25)}
.brand{font-size:.75rem;letter-spacing:.14em;text-transform:uppercase;color:#3dd9ff;font-weight:700;margin-bottom:14px}
h1{font-size:1.7rem;line-height:1.25;margin:0 0 8px}
.desc{color:#93a7b5;margin:0 0 26px;white-space:pre-wrap}
.field{margin-bottom:20px}
.field-label{display:block;font-size:.9rem;font-weight:600;margin-bottom:8px;color:#cfe0ea}
input[type="text"],input[type="email"],input[type="number"],input[type="date"],input[type="tel"],textarea,select{width:100%;background:#0b1015;border:1px solid #243443;border-radius:10px;color:#e8f0f5;padding:11px 13px;font:inherit;font-size:.94rem;outline:none}
input:focus,textarea:focus,select:focus{border-color:#3dd9ff}
textarea{resize:vertical;min-height:100px}
.choice{display:flex;align-items:center;gap:10px;margin:7px 0;color:#cfe0ea;font-size:.92rem}
.radio-group{margin-bottom:20px}
button{margin-top:6px;background:#3dd9ff;color:#06131a;border:0;border-radius:10px;padding:12px 22px;font:inherit;font-weight:700;cursor:pointer}
button:disabled{opacity:.6;cursor:wait}
.error{color:#ff8181;min-height:1.4em;margin:12px 0 0;font-size:.88rem}
.success{margin-top:8px;padding:20px;border:1px solid rgba(61,225,158,.35);background:rgba(61,225,158,.08);border-radius:12px}
.success h2{margin:0 0 6px;font-size:1.1rem;color:#3de19e}
.success p{margin:0;color:#93a7b5;font-size:.9rem}
.footer{margin-top:22px;text-align:center;color:#64798a;font-size:.75rem}
.footer a{color:#3dd9ff;text-decoration:none}
[hidden]{display:none!important}
@media(max-width:520px){.wrap{padding:28px 14px 48px}.card{padding:20px}h1{font-size:1.4rem}}
</style>
</head>
<body>
<main class="wrap">
  <div class="card">
    <div class="brand">EdgeIQ Forms</div>
    <h1 id="page-title"></h1>
    <p class="desc" id="page-desc"></p>
    <form id="form" novalidate="false">
      <div id="fields"></div>
      <button type="submit">Submit response</button>
      <p class="error" id="error" role="alert"></p>
    </form>
    <section class="success" id="success" hidden>
      <h2 id="success-title">Response sent</h2>
      <p id="success-text">Thanks — your submission was received.</p>
    </section>
  </div>
  <div class="footer">Powered by <a href="https://edgeiqlabs.com/forms/">EdgeIQ Forms</a></div>
</main>
<script type="application/json" id="form-data">${payload}</script>
<script>
(function () {
  var data = JSON.parse(document.getElementById('form-data').textContent);
  var values = {};
  var fieldsHost = document.getElementById('fields');
  var form = document.getElementById('form');
  var errorEl = document.getElementById('error');
  var success = document.getElementById('success');
  var inputTypes = { text: 'text', email: 'email', number: 'number', date: 'date', phone: 'tel' };

  document.title = data.title + ' — EdgeIQ Forms';
  document.getElementById('page-title').textContent = data.title;
  document.getElementById('page-desc').textContent = data.description || '';
  document.getElementById('success-title').textContent = 'Response sent';
  document.getElementById('success-text').textContent = 'Thanks — your submission was received.';

  function addLabel(host, text, id) {
    var label = document.createElement('label');
    label.className = 'field-label';
    if (id) label.setAttribute('for', id);
    label.textContent = text;
    host.appendChild(label);
  }

  data.fields.forEach(function (field) {
    var wrap = document.createElement('div');
    wrap.className = 'field';
    var name = 'answer_' + field.id;
    var labelText = field.label + (field.required ? ' *' : '');
    var control;

    if (field.type === 'textarea') {
      addLabel(wrap, labelText, name);
      control = document.createElement('textarea');
      control.id = name;
      control.rows = 4;
      control.placeholder = field.placeholder || '';
      control.required = !!field.required;
      values[field.id] = '';
      control.addEventListener('input', function () { values[field.id] = control.value; });
      wrap.appendChild(control);
    } else if (field.type === 'select') {
      addLabel(wrap, labelText, name);
      control = document.createElement('select');
      control.id = name;
      control.required = !!field.required;
      var empty = document.createElement('option');
      empty.value = '';
      empty.textContent = 'Choose one';
      control.appendChild(empty);
      field.options.forEach(function (option) {
        var opt = document.createElement('option');
        opt.value = option;
        opt.textContent = option;
        control.appendChild(opt);
      });
      values[field.id] = '';
      control.addEventListener('change', function () { values[field.id] = control.value; });
      wrap.appendChild(control);
    } else if (field.type === 'radio') {
      var group = document.createElement('div');
      group.className = 'radio-group';
      var legend = document.createElement('div');
      legend.className = 'field-label';
      legend.textContent = labelText;
      group.appendChild(legend);
      field.options.forEach(function (option) {
        var row = document.createElement('label');
        row.className = 'choice';
        var radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = name;
        radio.value = option;
        radio.required = !!field.required;
        radio.addEventListener('change', function () { values[field.id] = option; });
        var text = document.createElement('span');
        text.textContent = option;
        row.appendChild(radio);
        row.appendChild(text);
        group.appendChild(row);
      });
      wrap.appendChild(group);
    } else if (field.type === 'checkbox') {
      var checkLabel = document.createElement('label');
      checkLabel.className = 'choice';
      control = document.createElement('input');
      control.type = 'checkbox';
      control.id = name;
      control.required = !!field.required;
      values[field.id] = false;
      control.addEventListener('change', function () { values[field.id] = control.checked; });
      var checkText = document.createElement('span');
      checkText.textContent = field.label;
      checkLabel.appendChild(control);
      checkLabel.appendChild(checkText);
      wrap.appendChild(checkLabel);
    } else {
      addLabel(wrap, labelText, name);
      control = document.createElement('input');
      control.type = inputTypes[field.type] || 'text';
      control.id = name;
      control.placeholder = field.placeholder || '';
      control.required = !!field.required;
      values[field.id] = '';
      control.addEventListener('input', function () { values[field.id] = control.value; });
      wrap.appendChild(control);
    }

    fieldsHost.appendChild(wrap);
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    errorEl.textContent = '';
    var button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    var answers = {};
    data.fields.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(values, field.id)) {
        answers[field.id] = values[field.id];
      } else {
        answers[field.id] = field.type === 'checkbox' ? false : '';
      }
    });

    fetch('/api/forms/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: data.id, answers: answers })
    })
      .then(function (res) {
        return res.json().then(function (body) { return { ok: res.ok, body: body }; });
      })
      .then(function (result) {
        if (!result.ok) {
          errorEl.textContent = result.body.error || 'Could not submit the form.';
          button.disabled = false;
          return;
        }
        form.hidden = true;
        success.hidden = false;
      })
      .catch(function () {
        errorEl.textContent = 'Could not submit the form. Please try again.';
        button.disabled = false;
      });
  });
})();
</script>
</body>
</html>`);
}

export async function onRequest(context) {
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    return html('Method not allowed', 405);
  }

  let id = context.params && context.params.id;
  if (!id) {
    const path = new URL(context.request.url).pathname;
    id = path.split('/f/')[1] || '';
  }
  try {
    id = decodeURIComponent(id);
  } catch {
    return notFoundPage();
  }
  id = stripHtml(id).toLowerCase();
  if (!/^[a-f0-9]{12}$/.test(id)) {
    return notFoundPage();
  }

  try {
    const stored = await context.env.PULSE_KV.get(`forms:form:${id}`, 'json');
    if (!stored || stored.id !== id) {
      return notFoundPage();
    }
    return formPage(stored);
  } catch (e) {
    return notFoundPage();
  }
}
