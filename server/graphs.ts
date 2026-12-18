// Cloud graph storage shared by the web API and the MCP server: limits are checked here,
// and every change is announced so open editors can follow it live.

import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { assertCanCreate, checkGraphData, cleanName, HttpError, isAdmin, regularTotals, SERVER_FULL, type Member } from './limits.ts'
import { getSettings } from './settings.ts'

export interface GraphRow {
  id: string
  owner: string
  name: string
  data: string
  lines: number
  bytes: number
  version: number
  created_at: number
  updated_at: number
}

export const graphOut = (r: GraphRow) => ({
  id: r.id,
  name: r.name,
  data: JSON.parse(r.data),
  lines: r.lines,
  bytes: r.bytes,
  version: r.version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

/** A change to a graph: who made it (a browser tab's id, or "agent") and the new version. */
export interface GraphEvent {
  id: string
  version: number
  /** null when deleted. */
  deleted?: true
  by: string
}

type Listener = (e: GraphEvent) => void
const listeners = new Map<string, Set<Listener>>()

export function onGraphChange(id: string, fn: Listener): () => void {
  let set = listeners.get(id)
  if (!set) listeners.set(id, (set = new Set()))
  set.add(fn)
  return () => {
    set.delete(fn)
    if (!set.size) listeners.delete(id)
  }
}

const emit = (e: GraphEvent) => listeners.get(e.id)?.forEach((fn) => fn(e))

/** Cloud ids start with "c" (local ones with "l"), so a /g/<id> URL says where a graph lives. */
const newGraphId = () => 'c' + randomBytes(9).toString('base64url').replace(/[-_]/g, '').slice(0, 11).toLowerCase()

export function graphStore(db: DatabaseSync) {
  const get = (owner: string, id: string) => {
    const row = db.prepare('SELECT * FROM graphs WHERE id = ? AND owner = ?').get(id, owner) as GraphRow | undefined
    if (!row) throw new HttpError(404, 'not_found', `No cloud graph with id ${id}.`)
    return row
  }

  return {
    list: (owner: string) => db.prepare('SELECT * FROM graphs WHERE owner = ? ORDER BY updated_at DESC').all(owner) as unknown as GraphRow[],

    get,

    create(u: Member, input: { name?: unknown; data?: unknown; createdAt?: unknown }) {
      const s = getSettings(db)
      const { json, bytes, lines } = checkGraphData(input.data, u, s)
      assertCanCreate(db, u, s, bytes)
      const now = Date.now()
      const created = typeof input.createdAt === 'number' && input.createdAt > 0 && input.createdAt <= now ? input.createdAt : now
      const id = newGraphId()
      db.prepare('INSERT INTO graphs (id, owner, name, data, lines, bytes, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)').run(
        id,
        u.id,
        cleanName(input.name),
        json,
        lines,
        bytes,
        created,
        now,
      )
      return get(u.id, id)
    },

    /**
     * Change a graph's name and/or data. With `baseVersion`, refuses (409) when someone else
     * saved in between, so a stale editor can't silently overwrite an agent's edit.
     */
    update(u: Member, id: string, input: { name?: unknown; data?: unknown; baseVersion?: unknown }, by: string) {
      const s = getSettings(db)
      const row = get(u.id, id)
      if (typeof input.baseVersion === 'number' && input.baseVersion !== row.version) {
        throw new HttpError(409, 'conflict', 'This graph was changed somewhere else.')
      }
      let { data: json, bytes, lines } = row
      if (input.data !== undefined) ({ json, bytes, lines } = checkGraphData(input.data, u, s))
      // Growing past the server-wide storage cap is refused too.
      if (!isAdmin(u) && bytes > row.bytes && regularTotals(db).bytes + bytes - row.bytes > s.globalBytesCap) {
        throw new HttpError(507, 'server_full', SERVER_FULL)
      }
      const name = input.name !== undefined ? cleanName(input.name) : row.name
      const now = Date.now()
      const version = row.version + 1
      db.prepare('UPDATE graphs SET name = ?, data = ?, lines = ?, bytes = ?, version = ?, updated_at = ? WHERE id = ?').run(
        name,
        json,
        lines,
        bytes,
        version,
        now,
        row.id,
      )
      emit({ id: row.id, version, by })
      return { ...row, name, data: json, lines, bytes, version, updated_at: now }
    },

    remove(owner: string, id: string, by: string) {
      const row = get(owner, id)
      db.prepare('DELETE FROM graphs WHERE id = ?').run(row.id)
      emit({ id: row.id, version: row.version + 1, deleted: true, by })
      return row
    },
  }
}

export type GraphStore = ReturnType<typeof graphStore>
