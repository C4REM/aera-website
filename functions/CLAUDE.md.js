// Keep the repo's notes for Claude off the public site.
export const onRequest = () => new Response('Not found', { status: 404 });
