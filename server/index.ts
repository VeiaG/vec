// Vec server. Production: serves the SPA + /api from one port. Development: run next to
// Vite (`npm run dev`), which proxies /api here.
// Runs as TypeScript directly on Node ≥ 24 (type stripping): `node server/index.ts`.

import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { openDb } from './db.ts'

const cfg = loadConfig()
const db = openDb(cfg.dataDir)
const { app } = await createApp(db, cfg)

serve({ fetch: app.fetch, port: cfg.port, hostname: '0.0.0.0' }, (info) => {
  console.log(`Vec listening on :${info.port} (${cfg.production ? 'production' : 'development'}, data in ${cfg.dataDir})`)
})
