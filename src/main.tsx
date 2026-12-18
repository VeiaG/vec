// Single entry point. The app is one SPA; the path picks what to load:
//   /docs, /docs/<page>#<section>   documentation
//   /g/<id>                          a graph (anything else opens the last graph)
// Each part is loaded on demand, so the docs don't pull in the 3D viewport and vice versa.

// Old documentation URL (/docs.html#<anchor>) → /docs#<anchor>; the docs then canonicalise it.
if (location.pathname === '/docs.html') history.replaceState(null, '', `/docs${location.hash}`)

const isDocs = location.pathname === '/docs' || location.pathname.startsWith('/docs/')
void (isDocs ? import('./docs/docsMain') : import('./appMain'))
