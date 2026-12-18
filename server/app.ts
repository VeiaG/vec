// The Hono app: auth, API, the MCP endpoint and (in production) the built SPA.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { compress } from 'hono/compress'
import { requireMcpAuth } from '@better-auth/mcp'
import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider'
import { createAuth, mcpResource } from './auth.ts'
import type { Config } from './config.ts'
import { migrateApp } from './db.ts'
import { graphStore } from './graphs.ts'
import { createWriteLimiter, memberOf } from './limits.ts'
import { handleMcp } from './mcp/server.ts'
import { apiRoutes } from './routes.ts'
import { robots, sitemap, withHead } from './seo.ts'

export async function createApp(db: DatabaseSync, cfg: Config) {
  const { auth, migrate } = createAuth(db, cfg)
  await migrate()
  migrateApp(db)

  const graphs = graphStore(db)
  const limitWrites = createWriteLimiter()

  const app = new Hono()
  app.get('/healthz', (c) => c.text('ok'))
  // Streams (live graph events, MCP) must not be buffered by compression.
  const compressor = compress()
  app.use((c, next) => (c.req.path === '/mcp' || c.req.path.endsWith('/events') ? next() : compressor(c, next)))

  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))
  app.route('/api', apiRoutes(db, auth, cfg, graphs, limitWrites))

  // ── MCP ──
  // Discovery for MCP clients: the protected resource (RFC 9728) names the authorization
  // server, whose metadata (RFC 8414) lives under its issuer path /api/auth.
  const resourceMetadata = (c: { json: (o: object) => Response }) =>
    c.json({
      resource: mcpResource(cfg),
      authorization_servers: [`${cfg.baseUrl}/api/auth`],
      bearer_methods_supported: ['header'],
      scopes_supported: ['openid', 'profile', 'email', 'offline_access'],
      resource_name: 'Vec',
      resource_documentation: `${cfg.baseUrl}/docs`,
    })
  app.get('/.well-known/oauth-protected-resource', resourceMetadata)
  app.get('/.well-known/oauth-protected-resource/mcp', resourceMetadata)
  const asMetadata = oauthProviderAuthServerMetadata(auth)
  const oidcMetadata = oauthProviderOpenIdConfigMetadata(auth)
  app.get('/.well-known/oauth-authorization-server/api/auth', (c) => asMetadata(c.req.raw))
  app.get('/.well-known/oauth-authorization-server', (c) => asMetadata(c.req.raw))
  app.get('/.well-known/openid-configuration/api/auth', (c) => oidcMetadata(c.req.raw))
  app.get('/api/auth/.well-known/openid-configuration', (c) => oidcMetadata(c.req.raw))

  const mcpHandler = requireMcpAuth(
    auth,
    async (request, claims) => {
      const user = typeof claims.sub === 'string' ? memberOf(db, claims.sub) : null
      if (!user || user.banned) return Response.json({ error: 'invalid_token', error_description: 'This account no longer exists.' }, { status: 401 })
      // Access tokens are self-contained JWTs: also require that the user hasn't disconnected the app.
      const client = typeof claims.azp === 'string' ? claims.azp : typeof claims.client_id === 'string' ? claims.client_id : ''
      if (!db.prepare('SELECT 1 FROM oauthConsent WHERE userId = ? AND clientId = ?').get(user.id, client)) {
        return Response.json(
          { error: 'invalid_token', error_description: 'This app was disconnected from the account.' },
          { status: 401, headers: { 'www-authenticate': `Bearer error="invalid_token", resource_metadata="${cfg.baseUrl}/.well-known/oauth-protected-resource/mcp"` } },
        )
      }
      return handleMcp({ db, cfg, graphs, limitWrites }, user, request)
    },
    { resource: mcpResource(cfg) },
  )
  app.on(['GET', 'POST', 'DELETE'], '/mcp', (c) => mcpHandler(c.req.raw))
  app.all('/.well-known/*', (c) => c.notFound())
  app.all('/api/*', (c) => c.json({ error: 'not_found', message: 'No such endpoint.' }, 404))

  if (cfg.distDir) serveSpa(app, cfg.distDir, cfg.baseUrl)
  return { app, auth }
}

function serveSpa(app: Hono, root: string, baseUrl: string) {
  // Old documentation URL; the browser keeps the #anchor across the redirect.
  app.get('/docs.html', (c) => c.redirect('/docs', 301))
  app.get('/robots.txt', (c) => c.text(robots(baseUrl)))
  app.get('/sitemap.xml', (c) => c.body(sitemap(baseUrl), 200, { 'Content-Type': 'application/xml; charset=utf-8' }))
  // Page paths (/, /g/<id>, /docs/…, /login…) get index.html with that page's title, description and
  // preview tags; never cached, so a deploy is picked up. Read once: the build doesn't change while running.
  let index: string | null = null
  app.get('*', async (c, next) => {
    if (/\.[a-z0-9]+$/i.test(c.req.path)) return next()
    index ??= await readFile(join(root, 'index.html'), 'utf8')
    c.header('Cache-Control', 'no-cache')
    return c.html(withHead(index, c.req.path, baseUrl))
  })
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
  // A missing file (a path with an extension) stays a 404.
  app.get('*', (c) => c.notFound())
}
