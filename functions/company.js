// Preserve the old query-based profile URL and consolidate it onto the existing profile path.
function unavailable(status) {
  return new Response(status === 404 ? 'Company not found.' : 'Company profile temporarily unavailable.', {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const slugs = url.searchParams.getAll('c');
  if (slugs.length === 0) return Response.redirect(new URL('/companies', url), 301);
  const [slug] = slugs;
  if (slugs.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return unavailable(404);
  const profile = new URL('/companies/' + slug, url);
  try {
    const response = await context.env.ASSETS.fetch(new Request(profile, { method: 'HEAD' }));
    if (response.ok) return Response.redirect(profile, 301);
    return unavailable(response.status === 404 ? 404 : 503);
  } catch {
    return unavailable(503);
  }
}
