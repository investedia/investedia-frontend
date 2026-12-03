// Preserve the old query-based profile URL and consolidate it onto the existing profile path.
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const slugs = url.searchParams.getAll('c');
  if (slugs.length === 0) return Response.redirect(new URL('/companies', url), 301);
  const [slug] = slugs;
  if (slugs.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return context.next();
  const profile = new URL('/companies/' + slug, url);
  const response = await context.env.ASSETS.fetch(new Request(profile, { method: 'HEAD' }));
  return response.ok ? Response.redirect(profile, 301) : context.next();
}
