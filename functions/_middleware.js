/**
 * EdgeIQ Labs — global testimonial embed injection
 *
 * Adds one shared widget script to marketing HTML responses so approved
 * customer proof is maintained in one place instead of hand-edited per page.
 * Skips API, admin, checkout, account, dashboard, hosted forms and assets.
 */

const SKIP_PREFIXES = [
  '/api/',
  '/testimonials/',
  '/checkout/',
  '/account/',
  '/dashboard/',
  '/f/',
  '/assets/',
  '/css/',
  '/js/',
  '/tools/password-strength/',
];

const HUB_PATHS = new Set([
  '/', '/index.html', '/products', '/products/', '/tools', '/tools/',
  '/free-tools', '/free-tools/', '/bundles', '/bundles/',
]);

function safeSlug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function productFromPath(pathname) {
  if (HUB_PATHS.has(pathname)) return 'all';
  const first = pathname.split('/').filter(Boolean)[0] || '';
  return safeSlug(first) || 'all';
}

function shouldSkip(pathname) {
  return SKIP_PREFIXES.some(prefix => pathname.startsWith(prefix));
}

export async function onRequest(context) {
  const { request, next } = context;
  const response = await next();

  if (request.method !== 'GET') return response;
  if (!response || response.status !== 200) return response;

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('text/html')) return response;

  const url = new URL(request.url);
  if (shouldSkip(url.pathname)) return response;

  const html = await response.text();
  if (!/<\/body\s*>/i.test(html)) return new Response(html, withSafeHeaders(response));
  if (html.includes('data-edgeiq-testimonials')) return new Response(html, withSafeHeaders(response));

  const product = productFromPath(url.pathname);
  const tag = `<script defer src="/js/testimonials.js?v=1" data-edgeiq-testimonials="1" data-product="${product}"></script>`;
  const injected = html.replace(/<\/body\s*>/i, `${tag}\n</body>`);

  return new Response(injected, withSafeHeaders(response));
}

function withSafeHeaders(response) {
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  return {
    status: response.status,
    statusText: response.statusText,
    headers,
  };
}
