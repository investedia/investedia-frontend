// Security headers for HTML pages rendered by Pages Functions. Cloudflare Pages does not apply the static
// _headers file to Function responses, so these routes set the same values themselves.
// Keep in sync with /_headers (tests/functions-security-headers.test.mjs checks this).
export const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=86400',
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  'Content-Security-Policy-Report-Only': "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://api.investedia.com https://lfjyoeusblhfpmgwbrhj.supabase.co wss://lfjyoeusblhfpmgwbrhj.supabase.co https://cloudflareinsights.com wss://ws-feed.exchange.coinbase.com https://api.coinbase.com; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; worker-src 'self' blob:; manifest-src 'self'; form-action 'self'; frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
};

export function secure(response) {
  if (!(response instanceof Response)) return response;
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

export const withSecurityHeaders = handler => async context => secure(await handler(context));
