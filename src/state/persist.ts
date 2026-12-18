// Persistence: every graph is a record in IndexedDB; the one being edited is
// autosaved there and mirrored (compressed) into the URL hash, so the address
// bar is always a shareable link. Opening someone else's link imports it as a
// new graph instead of overwriting yours.

import { getRecord, listRecords, putRecord, type DocRecord } from './db'
import { normalize } from './groups'
import { EXAMPLES } from './examples'
import { getDoc, makeLines, newId, PALETTE, useStore, type Doc, type Line } from './store'

const LEGACY_KEY = 'vector-playground:v1' // single-document storage from before IndexedDB
const CURRENT_KEY = 'vector-playground:current'
const BACKUP_KEY = 'vector-playground:backup' // last-saved copy of the open graph, just in case

// ── compact serialized form (short keys keep URLs small) ──

interface SLine {
  t: string
  c?: string
  h?: 1
  s?: [number, number, number]
  b?: 1
  /** Group header. */
  k?: 'g'
  /** Collapsed group. */
  x?: 1
  /** Index (in this list) of the group header this line belongs to. */
  g?: number
}
export interface SDoc {
  v: 1
  l: SLine[]
  a?: 'rad'
  m?: '2d' | '3d'
  p?: 'ortho'
}

export function serialize(doc: Doc): SDoc {
  return {
    v: 1,
    l: doc.lines.map((l) => {
      if (l.kind === 'group') {
        const g: SLine = { t: l.text, k: 'g' }
        if (!l.visible) g.h = 1
        if (l.collapsed) g.x = 1
        return g
      }
      const s: SLine = { t: l.text, c: l.color }
      const gi = l.group ? doc.lines.findIndex((h) => h.id === l.group) : -1
      if (gi >= 0) s.g = gi
      if (!l.visible) s.h = 1
      if (l.slider) s.s = [l.slider.min, l.slider.max, l.slider.step]
      if (l.showBasis) s.b = 1
      return s
    }),
    ...(doc.angle === 'rad' ? { a: 'rad' as const } : {}),
    ...(doc.view !== 'auto' ? { m: doc.view } : {}),
    ...(doc.projection === 'ortho' ? { p: 'ortho' as const } : {}),
  }
}

export function deserialize(input: unknown): Doc | null {
  const d = input as SDoc
  if (!d || d.v !== 1 || !Array.isArray(d.l)) return null
  const raw = d.l.filter((s) => typeof s?.t === 'string')
  const ids = raw.map(() => newId())
  const lines: Line[] = raw.map((s, i) =>
    s.k === 'g'
      ? { id: ids[i], text: s.t, color: '', visible: !s.h, kind: 'group' as const, ...(s.x ? { collapsed: true } : {}) }
      : {
      id: ids[i],
      text: s.t,
      color: typeof s.c === 'string' && /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : PALETTE[i % PALETTE.length],
      visible: !s.h,
      ...(Array.isArray(s.s) && s.s.every(Number.isFinite) ? { slider: { min: s.s[0], max: s.s[1], step: s.s[2] } } : {}),
      ...(s.b ? { showBasis: true } : {}),
      ...(typeof s.g === 'number' && raw[s.g]?.k === 'g' ? { group: ids[s.g] } : {}),
    },
  )
  return {
    lines: normalize(lines),
    angle: d.a === 'rad' ? 'rad' : 'deg',
    view: d.m === '2d' || d.m === '3d' ? d.m : 'auto',
    projection: d.p === 'ortho' ? 'ortho' : 'persp',
  }
}

// ── base64url + deflate ──

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

function toB64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}

export async function encodeDoc(doc: Doc): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(serialize(doc)))
  return toB64url(await pipe(json, new CompressionStream('deflate-raw')))
}

async function decodeHash(hash: string): Promise<SDoc | null> {
  try {
    const bytes = await pipe(fromB64url(hash), new DecompressionStream('deflate-raw'))
    const d = JSON.parse(new TextDecoder().decode(bytes))
    return deserialize(d) ? (d as SDoc) : null
  } catch {
    return null
  }
}

// ── records ──

export function newRecord(name: string, data: SDoc): DocRecord<SDoc> {
  const now = Date.now()
  return { id: newId(), name, createdAt: now, updatedAt: now, data }
}

/** "Untitled", "Untitled 2", … — the first name not taken by an existing graph. */
export async function freeName(base: string): Promise<string> {
  const names = new Set((await listRecords()).map((r) => r.name))
  if (!names.has(base)) return base
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`
}

/** Put a record into the store as the graph being edited. */
export function showRecord(rec: DocRecord<SDoc>) {
  const doc = deserialize(rec.data) ?? { lines: makeLines(['']), angle: 'deg', view: 'auto', projection: 'persp' }
  useStore.setState({ ...doc, docId: rec.id, docName: rec.name, focusId: null })
  localStorage.setItem(CURRENT_KEY, rec.id)
  document.title = `${rec.name} — Vec`
}

/**
 * URL hash formats:
 *   #<id>           the graph open in this tab (kept short; lets a reload reopen it)
 *   #s=<data>       a share link: the whole graph, compressed
 *   #<id>.<data>    older address-bar format, and #<data> older share links — still read
 */
function parseHash(hash: string): { id?: string; data?: string } {
  if (hash.startsWith('s=')) return { data: hash.slice(2) }
  const dot = hash.indexOf('.')
  if (dot > 0) return { id: hash.slice(0, dot), data: hash.slice(dot + 1) }
  if (/^l[0-9a-z]{4,16}$/.test(hash)) return { id: hash }
  return { data: hash }
}

/**
 * Pick the graph to open at startup:
 * the id in the path (/g/<id>) if it is one of our graphs; else shared data in the hash,
 * imported as a new graph; otherwise the last open graph, else the most recent,
 * else a fresh one. Also migrates the pre-IndexedDB single document.
 */
export async function loadInitial(): Promise<void> {
  const records = await listRecords<SDoc>()

  const hash = location.hash.replace(/^#/, '')
  // Graphs live at /g/<id>; a hash carries shared data (#s=…) or an old-style id.
  const pathId = /^\/g\/([^/?#]+)/.exec(location.pathname)?.[1]
  const link = { ...parseHash(hash), ...(pathId ? { id: decodeURIComponent(pathId) } : {}) }

  if (records.length === 0) {
    // First run with IndexedDB: adopt the old single document. An old-style hash
    // (no id) is that same document, possibly newer, so prefer it and don't import it twice.
    let data: SDoc | null = null
    if (link.data && !link.id) data = await decodeHash(link.data)
    if (!data) {
      try {
        const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null') as SDoc | null
        if (legacy && deserialize(legacy)) data = legacy
      } catch {
        /* unreadable legacy data — start fresh */
      }
    }
    const rec = data
      ? newRecord('My graph', data)
      : newRecord(EXAMPLES[0].title, serialize({ lines: makeLines(EXAMPLES[0].lines), angle: 'deg', view: 'auto', projection: 'persp' }))
    await putRecord(rec)
    showRecord(rec)
    return
  }

  const currentId = localStorage.getItem(CURRENT_KEY)
  const current = records.find((r) => r.id === currentId) ?? records[0]

  if (hash || pathId) {
    const own = link.id ? records.find((r) => r.id === link.id) : undefined
    if (own) {
      showRecord(own)
      return
    }
    const shared = link.data ? await decodeHash(link.data) : null
    if (shared) {
      const rec = newRecord(await freeName('Shared graph'), shared)
      await putRecord(rec)
      showRecord(rec)
      return
    }
  }
  showRecord(current)
}

// ── autosave ──

let timer: number | undefined
let pending: (() => Promise<void>) | null = null

/** Write the open graph now (used before switching to another one). */
export async function flushSave() {
  clearTimeout(timer)
  const p = pending
  pending = null
  if (p) await p()
}

async function saveCurrent() {
  const s = useStore.getState()
  if (!s.docId) return
  const data = serialize(getDoc())
  const old = await getRecord<SDoc>(s.docId)
  const now = Date.now()
  await putRecord<SDoc>({ id: s.docId, name: s.docName, createdAt: old?.createdAt ?? now, updatedAt: now, data })
  localStorage.setItem(BACKUP_KEY, JSON.stringify({ id: s.docId, name: s.docName, data }))
  useStore.setState((st) => ({ listVersion: st.listVersion + 1 }))
}

/** The address bar shows just `/g/<graph id>`; the content goes into a link only on Share. */
function updateUrl() {
  const id = useStore.getState().docId
  if (!id) return
  const want = `/g/${encodeURIComponent(id)}`
  if (location.pathname !== want || location.hash) history.replaceState(null, '', want)
}

/** Debounced save to IndexedDB whenever the open graph changes. */
export function startAutosave(): () => void {
  updateUrl()
  // Best effort: write pending edits when the tab goes away.
  addEventListener('pagehide', () => void flushSave())
  return useStore.subscribe((s, prev) => {
    if (s.docId !== prev.docId) {
      // Switched graphs: nothing to save, just point the URL at the new one.
      updateUrl()
      return
    }
    const changed =
      s.lines !== prev.lines || s.angle !== prev.angle || s.view !== prev.view || s.projection !== prev.projection || s.docName !== prev.docName
    if (!changed) return
    pending = saveCurrent
    clearTimeout(timer)
    timer = window.setTimeout(() => void flushSave(), 300)
  })
}

/** A link carrying the whole open graph; opening it imports a copy. The address bar is left alone. */
export async function shareUrl(): Promise<string> {
  return `${location.origin}/#s=${await encodeDoc(getDoc())}`
}
