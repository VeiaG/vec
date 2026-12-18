// What a user may store, and why not when they can't. Admins are never limited, and
// their graphs don't count toward the server-wide caps.

import type { DatabaseSync } from 'node:sqlite'
import type { Settings } from './settings.ts'

export class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export interface Member {
  id: string
  role: string | null
  graphLimit: number | null
  banned?: number | null
}

export const isAdmin = (u: Pick<Member, 'role'>) => (u.role ?? '').split(',').includes('admin')

export function memberOf(db: DatabaseSync, userId: string): Member | null {
  const row = db.prepare('SELECT id, role, graphLimit, banned FROM "user" WHERE id = ?').get(userId) as Member | undefined
  return row ?? null
}

/** The user's cloud-graph limit (null = unlimited). */
export const graphLimitOf = (u: Member, s: Settings): number | null => (isAdmin(u) ? null : (u.graphLimit ?? s.defaultGraphLimit))

/** Totals over regular users' graphs (what the server-wide caps measure). */
export function regularTotals(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT count(*) AS graphs, coalesce(sum(g.bytes), 0) AS bytes
         FROM graphs g JOIN "user" u ON u.id = g.owner
        WHERE coalesce(u.role, '') NOT LIKE '%admin%'`,
    )
    .get() as { graphs: number; bytes: number }
}

export const SERVER_FULL = 'Sorry — the server can’t take more cloud graphs right now. Your graph stays in this browser.'

/** Check a new graph against the user's and the server's limits. */
export function assertCanCreate(db: DatabaseSync, u: Member, s: Settings, bytes: number) {
  if (isAdmin(u)) return
  const limit = graphLimitOf(u, s)!
  const { n } = db.prepare('SELECT count(*) AS n FROM graphs WHERE owner = ?').get(u.id) as { n: number }
  if (n >= limit) {
    throw new HttpError(403, 'graph_limit', `You can keep ${limit} cloud ${limit === 1 ? 'graph' : 'graphs'}. Move one to this browser or delete it to make room.`)
  }
  const t = regularTotals(db)
  if (t.graphs >= s.globalGraphCap || t.bytes + bytes > s.globalBytesCap) throw new HttpError(507, 'server_full', SERVER_FULL)
}

/** Check a graph's contents; returns the JSON to store and its size. */
export function checkGraphData(data: unknown, u: Member, s: Settings) {
  const lines = (data as { l?: unknown })?.l
  if (!data || typeof data !== 'object' || !Array.isArray(lines)) throw new HttpError(400, 'bad_data', 'That doesn’t look like a graph.')
  const json = JSON.stringify(data)
  const bytes = Buffer.byteLength(json)
  if (!isAdmin(u)) {
    if (lines.length > s.maxLines) throw new HttpError(413, 'too_many_lines', `A cloud graph can have at most ${s.maxLines} lines.`)
    if (bytes > s.maxBytes) throw new HttpError(413, 'too_large', `A cloud graph can be at most ${Math.round(s.maxBytes / 1024)} KB.`)
  }
  return { json, bytes, lines: lines.length }
}

export function cleanName(name: unknown): string {
  const n = typeof name === 'string' ? name.trim().slice(0, 120) : ''
  return n || 'Untitled'
}

/** Naive per-user write limiter: at most `perMinute` writes in any 60 s (admins exempt). */
export type WriteLimiter = (u: Member, perMinute: number) => void

export function createWriteLimiter(): WriteLimiter {
  const hits = new Map<string, number[]>()
  return (u: Member, perMinute: number) => {
    if (isAdmin(u)) return
    const now = Date.now()
    const recent = (hits.get(u.id) ?? []).filter((t) => now - t < 60_000)
    if (recent.length >= perMinute) throw new HttpError(429, 'slow_down', 'Too many saves in a minute — wait a moment.')
    recent.push(now)
    hits.set(u.id, recent)
  }
}
