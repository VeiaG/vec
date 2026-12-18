// Single entry point. The app is one SPA; the path picks what to load:
//   /docs, /docs/<page>#<section>   documentation
//   /  (no hash)                     the landing page
//   /app, /g/<id>, /login, …         the app (share links /#s=… too)
// Each part is loaded on demand, so the docs don't pull in the 3D viewport and vice versa.

// Old documentation URL (/docs.html#<anchor>) → /docs#<anchor>; the docs then canonicalise it.
if (location.pathname === '/docs.html') history.replaceState(null, '', `/docs${location.hash}`)

const isDocs = location.pathname === '/docs' || location.pathname.startsWith('/docs/')
const isLanding = location.pathname === '/' && !location.hash
void (isDocs ? import('./docs/docsMain') : isLanding ? import('./landing/landingMain') : import('./appMain'))
