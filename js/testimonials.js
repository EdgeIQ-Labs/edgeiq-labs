(function () {
  if (window.__edgeiqTestimonialsLoaded) return;
  window.__edgeiqTestimonialsLoaded = true;

  var sourceTag = document.querySelector('script[data-edgeiq-testimonials]');
  if (!sourceTag || document.querySelector('.eq-proof')) return;

  var product = sourceTag.getAttribute('data-product') || 'all';
  var API = '/api/testimonials';

  var PRODUCTS = [
    ['phishsim', 'PhishSim'], ['compliance', 'Compliance'],
    ['compliance-shield', 'Compliance Shield'], ['shieldfill', 'ShieldFill'],
    ['forms', 'AI Forms Builder'], ['pulse', 'Pulse'], ['brandguard', 'BrandGuard'],
    ['repo-scanner', 'Repo Scanner'], ['certwatch', 'CertWatch'],
    ['sentinel', 'Sentinel'], ['shadow-db', 'Shadow DB'],
    ['vps', 'VPS Hosting'], ['bots', 'Bot Hosting'], ['game-hosting', 'Game Hosting'],
    ['web-hosting', 'Web Hosting'], ['other', 'Something else']
  ];

  if (!document.getElementById('eq-testimonials-style')) {
    var link = document.createElement('link');
    link.id = 'eq-testimonials-style';
    link.rel = 'stylesheet';
    link.href = '/css/testimonials.css?v=1';
    document.head.appendChild(link);
  }

  function starString(rating) {
    var n = Math.max(1, Math.min(5, Number(rating) || 5));
    return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
  }

  function render(items) {
    var hasItems = Array.isArray(items) && items.length > 0;

    var section = document.createElement('section');
    section.className = hasItems ? 'eq-proof' : 'eq-proof eq-proof-empty';
    section.setAttribute('aria-labelledby', 'eq-proof-title');

    var head = document.createElement('div');
    head.className = 'eq-proof-head';
    var title = document.createElement('h2');
    title.id = 'eq-proof-title';
    title.textContent = hasItems ? 'What customers are saying' : 'Help others choose EdgeIQ';
    var share = document.createElement('button');
    share.type = 'button';
    share.className = 'eq-proof-share';
    share.textContent = 'Share your experience';
    share.addEventListener('click', openModal);
    head.appendChild(title);
    head.appendChild(share);
    section.appendChild(head);

    if (!hasItems) {
      var emptyCopy = document.createElement('p');
      emptyCopy.className = 'eq-proof-empty-copy';
      emptyCopy.textContent = 'No customer stories are published yet. Share yours to help the next team decide.';
      section.appendChild(emptyCopy);
    }

    if (hasItems) {
      var grid = document.createElement('div');
      grid.className = 'eq-proof-grid';
      items.slice(0, 3).forEach(function (item) {
      var card = document.createElement('article');
      card.className = 'eq-proof-card';

      var stars = document.createElement('div');
      stars.className = 'eq-proof-stars';
      stars.setAttribute('aria-label', (item.rating || 5) + ' out of 5 stars');
      stars.textContent = starString(item.rating);

      var quote = document.createElement('p');
      quote.className = 'eq-proof-quote';
      quote.textContent = '“' + (item.quote || '') + '”';

      var author = document.createElement('div');
      author.className = 'eq-proof-author';
      var initials = document.createElement('span');
      initials.className = 'eq-proof-avatar';
      initials.textContent = (item.name || 'C').trim().charAt(0).toUpperCase();
      var meta = document.createElement('span');
      var name = document.createElement('strong');
      name.textContent = item.name || 'Customer';
      meta.appendChild(name);
      var detail = String([item.role, item.company].filter(Boolean).join(' · '));
      if (detail) {
        var sub = document.createElement('small');
        sub.textContent = detail;
        meta.appendChild(sub);
      }
      author.appendChild(initials);
      author.appendChild(meta);

      card.appendChild(stars);
      card.appendChild(quote);
      card.appendChild(author);
      grid.appendChild(card);
    });
      section.appendChild(grid);
    }

    var anchor = document.querySelector('footer');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(section, anchor);
    else document.body.appendChild(section);

    buildModal(product);
  }

  function buildModal(activeProduct) {
    if (document.getElementById('eq-testimonial-modal')) return;

    var modal = document.createElement('div');
    modal.id = 'eq-testimonial-modal';
    modal.className = 'eq-modal';
    modal.hidden = true;

    var panel = document.createElement('div');
    panel.className = 'eq-modal-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'eq-modal-title');

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'eq-modal-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';

    var title = document.createElement('h2');
    title.id = 'eq-modal-title';
    title.textContent = 'Share your experience';

    var intro = document.createElement('p');
    intro.className = 'eq-modal-intro';
    intro.textContent = 'Real quotes only. We review every submission before it appears publicly.';

    var form = document.createElement('form');
    form.className = 'eq-modal-form';

    function field(labelText, input, required) {
      var wrap = document.createElement('label');
      wrap.className = 'eq-field';
      var span = document.createElement('span');
      span.textContent = labelText + (required ? ' *' : '');
      wrap.appendChild(span);
      wrap.appendChild(input);
      return wrap;
    }

    var name = document.createElement('input');
    name.name = 'name'; name.required = true; name.maxLength = 80; name.autocomplete = 'name';
    var role = document.createElement('input');
    role.name = 'role'; role.maxLength = 100; role.placeholder = 'Owner, IT lead, MSP engineer…';
    var company = document.createElement('input');
    company.name = 'company'; company.maxLength = 100; company.autocomplete = 'organization';
    var email = document.createElement('input');
    email.name = 'email'; email.type = 'email'; email.required = true; email.maxLength = 254; email.autocomplete = 'email';

    var productSelect = document.createElement('select');
    productSelect.name = 'product';
    PRODUCTS.forEach(function (pair) {
      var option = document.createElement('option');
      option.value = pair[0];
      option.textContent = pair[1];
      if (pair[0] === activeProduct || (activeProduct === 'all' && pair[0] === 'other')) option.selected = true;
      productSelect.appendChild(option);
    });

    var rating = document.createElement('select');
    rating.name = 'rating';
    [5, 4, 3, 2, 1].forEach(function (n) {
      var option = document.createElement('option');
      option.value = String(n);
      option.textContent = n + ' star' + (n === 1 ? '' : 's');
      if (n === 5) option.selected = true;
      rating.appendChild(option);
    });

    var quote = document.createElement('textarea');
    quote.name = 'quote'; quote.required = true; quote.minLength = 20; quote.maxLength = 600; quote.rows = 5;
    quote.placeholder = 'What changed after using EdgeIQ? Be specific about the outcome.';

    var consentWrap = document.createElement('label');
    consentWrap.className = 'eq-consent';
    var consent = document.createElement('input');
    consent.type = 'checkbox'; consent.name = 'consent'; consent.required = true;
    consentWrap.appendChild(consent);
    consentWrap.appendChild(document.createTextNode(' I consent to EdgeIQ Labs publishing this quote with my name, role and company.'));

    var honeypot = document.createElement('input');
    honeypot.type = 'text'; honeypot.name = 'website'; honeypot.tabIndex = -1;
    honeypot.autocomplete = 'off';
    honeypot.style.position = 'absolute'; honeypot.style.left = '-9999px';

    var status = document.createElement('p');
    status.className = 'eq-modal-status';
    status.setAttribute('role', 'status');

    var submit = document.createElement('button');
    submit.type = 'submit'; submit.className = 'eq-modal-submit'; submit.textContent = 'Submit for review';

    form.appendChild(field('Name', name, true));
    form.appendChild(field('Role', role, false));
    form.appendChild(field('Company', company, false));
    form.appendChild(field('Email', email, true));
    form.appendChild(field('Product', productSelect, true));
    form.appendChild(field('Rating', rating, true));
    form.appendChild(field('Your quote', quote, true));
    form.appendChild(consentWrap);
    form.appendChild(honeypot);
    form.appendChild(status);
    form.appendChild(submit);

    panel.appendChild(close);
    panel.appendChild(title);
    panel.appendChild(intro);
    panel.appendChild(form);
    modal.appendChild(panel);
    document.body.appendChild(modal);

    close.addEventListener('click', closeModal);
    modal.addEventListener('click', function (event) { if (event.target === modal) closeModal(); });
    document.addEventListener('keydown', function (event) { if (event.key === 'Escape' && !modal.hidden) closeModal(); });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      status.textContent = 'Submitting…';
      submit.disabled = true;
      try {
        var res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.value,
            role: role.value,
            company: company.value,
            email: email.value,
            product: productSelect.value,
            rating: Number(rating.value),
            quote: quote.value,
            consent: consent.checked,
            website: honeypot.value,
            source: 'widget',
          }),
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) throw new Error(data.error || 'Submission failed.');
        status.textContent = data.duplicate ? 'Already submitted — thanks!' : 'Thanks — submitted for review.';
        if (window.umami && typeof window.umami.track === 'function') {
          window.umami.track('testimonial_submitted', { product: productSelect.value, rating: Number(rating.value) });
        }
        form.reset();
      } catch (error) {
        status.textContent = error.message || 'Could not submit. Please try again.';
      } finally {
        submit.disabled = false;
      }
    });
  }

  function openModal() {
    var modal = document.getElementById('eq-testimonial-modal');
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('eq-modal-open');
    var first = modal.querySelector('input[name="name"]');
    if (first) first.focus();
  }

  function closeModal() {
    var modal = document.getElementById('eq-testimonial-modal');
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('eq-modal-open');
  }

  function load(product) {
    fetch(API + '?product=' + encodeURIComponent(product), { headers: { Accept: 'application/json' } })
      .then(function (res) { return res.ok ? res.json() : { testimonials: [] }; })
      .then(function (data) {
        var items = Array.isArray(data.testimonials) ? data.testimonials : [];
        if (!items.length && product !== 'all') return load('all');
        render(items);
      })
      .catch(function () {});
  }

  load(product);
})();
