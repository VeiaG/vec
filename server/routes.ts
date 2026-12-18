// /api: the signed-in user's cloud graphs, their usage, and the admin panel.

import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { Hono } from 'hono'
import type { Auth } from './auth.ts'
import type { Config } from './config.ts'
import {
  assertCanCreate,
  checkGraphData,
  cleanName,
  createWriteLimiter,
  graphLimitOf,
  HttpError,
  isAdmin,
  memberOf,
  regularTotals,
  SERVER_FULL,
  type Member,
} from './limits.ts'
import { getSettings, updateSettings } from './settings.ts'

type Env = { Variables: { member: Member } }

interface GraphRow {
  id: string
  name: string
  data: string
  lines: number
  bytes: number
  version: number
  created_at: number
  updated_at: number
}

const graphOut = (r: GraphRow) => ({
  id: r.id,
  name: r.name,
  data: JSON.parse(r.data),
  lines: r.lines,
  bytes: r.bytes,
  version: r.version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

/** Cloud ids start with "c" (local ones with "l"), so a /g/<id> URL says where to look. */
const newGraphId = () => 'c' + randomBytes(9).toString('base64url').replace(/[-_]/g, '').slice(0, 11).toLowerCase()

export function apiRoutes(db: DatabaseSync, auth: Auth, cfg: Config) {
  const api = new Hono<Env>()
  const limitWrites = createWriteLimiter()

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

  const own = (id: string, owner: string) => {
    const row = db.prepare('SELECT * FROM graphs WHERE id = ? AND owner = ?').get(id, owner) as GraphRow | undefined
    if (!row) throw new HttpError(404, 'not_found', 'No such cloud graph.')
    return row
  }

  api.get('/graphs', (c) => {
    const rows = db.prepare('SELECT * FROM graphs WHERE owner = ? ORDER BY updated_at DESC').all(c.get('member').id) as unknown as GraphRow[]
    return c.json(rows.map(graphOut))
  })

  api.get('/graphs/:id', (c) => c.json(graphOut(own(c.req.param('id'), c.get('member').id))))

  api.post('/graphs', async (c) => {
    const u = c.get('member')
    const s = getSettings(db)
    const body = (await c.req.json().catch(() => null)) as { name?: unknown; data?: unknown; createdAt?: unknown } | null
    limitWrites(u, s.writesPerMinute)
    const { json, bytes, lines } = checkGraphData(body?.data, u, s)
    assertCanCreate(db, u, s, bytes)
    const now = Date.now()
    const created = typeof body?.createdAt === 'number' && body.createdAt > 0 && body.createdAt <= now ? body.createdAt : now
    const id = newGraphId()
    db.prepare('INSERT INTO graphs (id, owner, name, data, lines, bytes, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)').run(
      id,
      u.id,
      cleanName(body?.name),
      json,
      lines,
      bytes,
      created,
      now,
    )
    return c.json(graphOut(own(id, u.id)), 201)
  })

  api.put('/graphs/:id', async (c) => {
    const u = c.get('member')
    const s = getSettings(db)
    const row = own(c.req.param('id'), u.id)
    const body = (await c.req.json().catch(() => null)) as { name?: unknown; data?: unknown } | null
    limitWrites(u, s.writesPerMinute)
    let { data: json, bytes, lines } = row
    if (body?.data !== undefined) ({ json, bytes, lines } = checkGraphData(body.data, u, s))
    // Growing past the server-wide storage cap is refused too.
    if (!isAdmin(u) && bytes > row.bytes && regularTotals(db).bytes + bytes - row.bytes > s.globalBytesCap) {
      throw new HttpError(507, 'server_full', SERVER_FULL)
    }
    const name = body?.name !== undefined ? cleanName(body.name) : row.name
    const now = Date.now()
    db.prepare('UPDATE graphs SET name = ?, data = ?, lines = ?, bytes = ?, version = version + 1, updated_at = ? WHERE id = ?').run(
      name,
      json,
      lines,
      bytes,
      now,
      row.id,
    )
    return c.json({ id: row.id, version: row.version + 1, updatedAt: now })
  })

  api.delete('/graphs/:id', (c) => {
    const row = own(c.req.param('id'), c.get('member').id)
    db.prepare('DELETE FROM graphs WHERE id = ?').run(row.id)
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
