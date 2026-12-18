// The Hono app: auth, API and (in production) the built SPA.

import type { DatabaseSync } from 'node:sqlite'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { compress } from 'hono/compress'
import { createAuth } from './auth.ts'
import type { Config } from './config.ts'
import { migrateApp } from './db.ts'
import { apiRoutes } from './routes.ts'

export async function createApp(db: DatabaseSync, cfg: Config) {
  const { auth, migrate } = createAuth(db, cfg)
  await migrate()
  migrateApp(db)

  const app = new Hono()
  app.get('/healthz', (c) => c.text('ok'))
  app.use(compress())

  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))
  app.route('/api', apiRoutes(db, auth, cfg))
  app.all('/api/*', (c) => c.json({ error: 'not_found', message: 'No such endpoint.' }, 404))

  if (cfg.distDir) serveSpa(app, cfg.distDir)
  return { app, auth }
}

function serveSpa(app: Hono, root: string) {
  // Old documentation URL; the browser keeps the #anchor across the redirect.
  app.get('/docs.html', (c) => c.redirect('/docs', 301))
  // Hashed build assets never change: cache them for a year.
  app.use(
    '/assets/*',
    serveStatic({
      root,
      onFound: (_path, c) => {
        c.header('Cache-Control', 'public, max-age=31536000, immutable')
      },
    }),
  )
  // Other files (favicon, …): short cache.
  app.use(
    '*',
    serveStatic({
      root,
      onFound: (path, c) => {
        c.header('Cache-Control', path.endsWith('.html') ? 'no-cache' : 'public, max-age=3600')
      },
    }),
  )
  // SPA: any other page path (/g/<id>, /docs/…, /login…) gets index.html, never cached so a deploy is picked up.
  // A missing file (a path with an extension) stays a 404.
  app.get('*', async (c, next) => {
    if (/\.[a-z0-9]+$/i.test(c.req.path)) return c.notFound()
    return serveStatic({
      root,
      path: 'index.html',
      onFound: (_path, c2) => {
        c2.header('Cache-Control', 'no-cache')
      },
    })(c, next)
  })
}
