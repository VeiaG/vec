// /api: the signed-in user's cloud graphs, their usage, and the admin panel.

import type { DatabaseSync } from 'node:sqlite'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { Auth } from './auth.ts'
import type { Config } from './config.ts'
import { graphOut, onGraphChange, type GraphStore } from './graphs.ts'
import { createWriteLimiter, graphLimitOf, HttpError, isAdmin, memberOf, regularTotals, SERVER_FULL, type Member, type WriteLimiter } from './limits.ts'
import { getSettings, updateSettings } from './settings.ts'

type Env = { Variables: { member: Member } }

export function apiRoutes(db: DatabaseSync, auth: Auth, cfg: Config, graphs: GraphStore, limitWrites: WriteLimiter = createWriteLimiter()) {
  const api = new Hono<Env>()

  api.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status as 400)
    console.error(err)
    return c.json({ error: 'server_error', message: 'Something went wrong on the server.' }, 500)
  })

  // Public: what the sign-in screen needs to know.
  api.get('/config', (c) => c.json({ registrationOpen: getSettings(db).registrationOpen, github: !!cfg.github }))

  // Everything below needs a signed-in, non-banned user.
  api.use('*', async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    const member = session ? memberOf(db, session.user.id) : null
    if (!member) throw new HttpError(401, 'signed_out', 'Sign in to use cloud graphs.')
    c.set('member', member)
    await next()
  })

  api.get('/me', (c) => {
    const u = c.get('member')
    const s = getSettings(db)
    const usage = db.prepare('SELECT count(*) AS graphs, coalesce(sum(bytes), 0) AS bytes FROM graphs WHERE owner = ?').get(u.id) as {
      graphs: number
      bytes: number
    }
    const t = regularTotals(db)
    const full = !isAdmin(u) && (t.graphs >= s.globalGraphCap || t.bytes >= s.globalBytesCap)
    return c.json({
      admin: isAdmin(u),
      usage,
      graphLimit: graphLimitOf(u, s),
      maxLines: isAdmin(u) ? null : s.maxLines,
      maxBytes: isAdmin(u) ? null : s.maxBytes,
      serverFull: full ? SERVER_FULL : null,
    })
  })

  // ── graphs ──

  /** Each browser tab sends its own id, so it can ignore the events of its own saves. */
  const by = (c: { req: { header: (n: string) => string | undefined } }) => (c.req.header('x-vec-client') ?? 'web').slice(0, 40)

  api.get('/graphs', (c) => c.json(graphs.list(c.get('member').id).map(graphOut)))

  api.get('/graphs/:id', (c) => c.json(graphOut(graphs.get(c.get('member').id, c.req.param('id')))))

  // Live changes to one graph (from an agent, another tab or device), as server-sent events.
  api.get('/graphs/:id/events', (c) => {
    const row = graphs.get(c.get('member').id, c.req.param('id'))
    return streamSSE(c, async (stream) => {
      const off = onGraphChange(row.id, (e) => void stream.writeSSE({ event: 'change', data: JSON.stringify(e) }))
      stream.onAbort(off)
      await stream.writeSSE({ event: 'hello', data: JSON.stringify({ version: graphs.get(row.owner, row.id).version }) })
      // Comments keep proxies from closing an idle connection.
      while (!stream.aborted) {
        await stream.sleep(25_000)
        if (!stream.aborted) await stream.write(': ping\n\n')
      }
      off()
    })
  })

  api.post('/graphs', async (c) => {
    const u = c.get('member')
    const body = ((await c.req.json().catch(() => null)) ?? {}) as { name?: unknown; data?: unknown; createdAt?: unknown }
    limitWrites(u, getSettings(db).writesPerMinute)
    return c.json(graphOut(graphs.create(u, body)), 201)
  })

  api.put('/graphs/:id', async (c) => {
    const u = c.get('member')
    const body = ((await c.req.json().catch(() => null)) ?? {}) as { name?: unknown; data?: unknown; baseVersion?: unknown }
    limitWrites(u, getSettings(db).writesPerMinute)
    const row = graphs.update(u, c.req.param('id'), body, by(c))
    return c.json({ id: row.id, version: row.version, updatedAt: row.updated_at })
  })

  api.delete('/graphs/:id', (c) => {
    graphs.remove(c.get('member').id, c.req.param('id'), by(c))
    return c.json({ ok: true })
  })

  // ── connected apps (MCP clients the user allowed) ──

  api.get('/connections', (c) => {
    const rows = db
      .prepare(
        `SELECT c.clientId, cl.name, c.createdAt,
                (SELECT max(t.createdAt) FROM oauthRefreshToken t WHERE t.userId = c.userId AND t.clientId = c.clientId) AS lastUsed
           FROM oauthConsent c LEFT JOIN oauthClient cl ON cl.clientId = c.clientId
          WHERE c.userId = ? ORDER BY c.createdAt DESC`,
      )
      .all(c.get('member').id)
    return c.json(rows)
  })

  /** Disconnect an app: forget the consent and every token it holds; /mcp refuses it from now on. */
  api.delete('/connections/:clientId', (c) => {
    const user = c.get('member').id
    const client = c.req.param('clientId')
    for (const table of ['oauthConsent', 'oauthRefreshToken', 'oauthAccessToken']) {
      db.prepare(`DELETE FROM ${table} WHERE userId = ? AND clientId = ?`).run(user, client)
    }
    return c.json({ ok: true })
  })

  // ── admin ──

  const adm = new Hono<Env>()
  adm.use('*', async (c, next) => {
    if (!isAdmin(c.get('member'))) throw new HttpError(403, 'forbidden', 'Admins only.')
    await next()
  })

  adm.get('/overview', (c) => {
    const s = getSettings(db)
    const users = (db.prepare('SELECT count(*) AS n FROM "user"').get() as { n: number }).n
    const all = db.prepare('SELECT count(*) AS graphs, coalesce(sum(bytes), 0) AS bytes FROM graphs').get()
    return c.json({ settings: s, users, regular: regularTotals(db), all })
  })

  adm.get('/users', (c) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.banned, u.graphLimit, u.createdAt,
                count(g.id) AS graphs, coalesce(sum(g.bytes), 0) AS bytes, max(g.updated_at) AS lastSave
           FROM "user" u LEFT JOIN graphs g ON g.owner = u.id
          GROUP BY u.id ORDER BY u.createdAt DESC`,
      )
      .all()
    return c.json(rows)
  })

  adm.patch('/users/:id', async (c) => {
    const id = c.req.param('id')
    const body = (await c.req.json().catch(() => ({}))) as { role?: unknown; graphLimit?: unknown }
    if (!memberOf(db, id)) throw new HttpError(404, 'not_found', 'No such user.')
    if (body.role !== undefined) {
      if (body.role !== 'admin' && body.role !== 'user') throw new HttpError(400, 'bad_role', 'Role must be "user" or "admin".')
      if (id === c.get('member').id && body.role !== 'admin') throw new HttpError(400, 'self', 'You can’t remove your own admin role.')
      db.prepare('UPDATE "user" SET role = ? WHERE id = ?').run(body.role, id)
    }
    if (body.graphLimit !== undefined) {
      const v = body.graphLimit
      if (v !== null && (typeof v !== 'number' || !Number.isInteger(v) || v < 0)) {
        throw new HttpError(400, 'bad_limit', 'The limit must be a whole number ≥ 0, or empty for the default.')
      }
      db.prepare('UPDATE "user" SET graphLimit = ? WHERE id = ?').run(v, id)
    }
    return c.json({ ok: true })
  })

  adm.put('/settings', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    try {
      return c.json(updateSettings(db, body))
    } catch (e) {
      throw new HttpError(400, 'bad_setting', (e as Error).message)
    }
  })

  api.route('/admin', adm)
  return api
}
