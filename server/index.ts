// Vec server. Production: serves the SPA + /api from one port. Development: run next to
// Vite (`npm run dev`), which proxies /api here.
// Runs as TypeScript directly on Node ≥ 24 (type stripping): `node server/index.ts`.

// The MCP tools reuse the app's language code from src/: register its import resolution first,
// then load the rest (static imports would be resolved before the hooks exist).
import './paths.ts'

const { serve } = await import('@hono/node-server')
const { createApp } = await import('./app.ts')
const { loadConfig } = await import('./config.ts')
const { openDb } = await import('./db.ts')

const cfg = loadConfig()
const db = openDb(cfg.dataDir)
const { app } = await createApp(db, cfg)

serve({ fetch: app.fetch, port: cfg.port, hostname: '0.0.0.0' }, (info) => {
  console.log(`Vec listening on :${info.port} for ${cfg.baseUrl} (${cfg.production ? 'production' : 'development'}, data in ${cfg.dataDir})`)
})
