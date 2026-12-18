// Vec server: serves the built SPA (dist/). Later phases add /api (accounts,
// cloud graphs), /mcp and live updates here.
// Runs as TypeScript directly on Node ≥ 24 (type stripping): `node server/index.ts`.

import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { compress } from 'hono/compress'

const DIST = process.env.DIST_DIR ?? './dist'
const PORT = Number(process.env.PORT ?? 3000)

const app = new Hono()

app.get('/healthz', (c) => c.text('ok'))

app.use(compress())

// Old documentation URL; the browser keeps the #anchor across the redirect.
app.get('/docs.html', (c) => c.redirect('/docs', 301))

// Hashed build assets never change: cache them for a year.
app.use(
  '/assets/*',
  serveStatic({
    root: DIST,
    onFound: (_path, c) => {
      c.header('Cache-Control', 'public, max-age=31536000, immutable')
    },
  }),
)
// Other files (favicon, …): short cache.
app.use(
  '*',
  serveStatic({
    root: DIST,
    onFound: (path, c) => {
      c.header('Cache-Control', path.endsWith('.html') ? 'no-cache' : 'public, max-age=3600')
    },
  }),
)

// SPA: any other page path (/g/<id>, /docs/…) gets index.html; never cached, so a new deploy is picked up.
// A missing file (a path with an extension) stays a 404.
app.get('*', async (c, next) => {
  if (/\.[a-z0-9]+$/i.test(c.req.path)) return c.notFound()
  return serveStatic({
    root: DIST,
    path: 'index.html',
    onFound: (_path, c2) => {
      c2.header('Cache-Control', 'no-cache')
    },
  })(c, next)
})

serve({ fetch: app.fetch, port: PORT, hostname: '0.0.0.0' }, (info) => console.log(`Vec listening on :${info.port}`))
