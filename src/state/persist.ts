// Persistence: every graph is a record in IndexedDB; the one being edited is
// autosaved there and mirrored (compressed) into the URL hash, so the address
// bar is always a shareable link. Opening someone else's link imports it as a
// new graph instead of overwriting yours.

import { getRecord, listRecords, putRecord, type DocRecord } from './db'
import { normalize } from './groups'
import { toast } from 'sonner'
import { getCloudGraph, isCloudId, knownVersion, updateCloudGraph, watchCloudGraph, type CloudError, type CloudGraph } from './cloud'
import { graphIdOf, graphPath, navigate } from './router'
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
  /** Group description. */
  d?: string
  /** Index (in this list) of the group header this line belongs to. */
  g?: number
}
export interface SDoc {
  v: 1
  l: SLine[]
  a?: 'rad'
  m?: '2d' | '3d'
  p?: 'ortho'
  /** Coordinate system: absent = Z up; 'y' = Y up; 'yl' = Y up, left-handed. */
  cs?: 'y' | 'yl'
}

export function serialize(doc: Doc): SDoc {
  return {
    v: 1,
    l: doc.lines.map((l) => {
      if (l.kind === 'group') {
        const g: SLine = { t: l.text, k: 'g' }
        if (!l.visible) g.h = 1
        if (l.collapsed) g.x = 1
        if (l.description?.trim()) g.d = l.description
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
    ...(doc.coords === 'y-up' ? { cs: 'y' as const } : doc.coords === 'y-up-left' ? { cs: 'yl' as const } : {}),
  }
}

export function deserialize(input: unknown): Doc | null {
  const d = input as SDoc
  if (!d || d.v !== 1 || !Array.isArray(d.l)) return null
  const raw = d.l.filter((s) => typeof s?.t === 'string')
  const ids = raw.map(() => newId())
  const lines: Line[] = raw.map((s, i) =>
    s.k === 'g'
      ? {
          id: ids[i],
          text: s.t,
          color: '',
          visible: !s.h,
          kind: 'group' as const,
          ...(s.x ? { collapsed: true } : {}),
          ...(typeof s.d === 'string' && s.d.trim() ? { description: s.d } : {}),
        }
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
    coords: d.cs === 'y' ? 'y-up' : d.cs === 'yl' ? 'y-up-left' : 'z-up',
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
  const doc = deserialize(rec.data) ?? { lines: makeLines(['']), angle: 'deg', view: 'auto', projection: 'persp', coords: 'z-up' }
  useStore.setState({ ...doc, docId: rec.id, docName: rec.name, focusId: null })
  remember(rec.id, rec.name, serialize(useStore.getState()))
  localStorage.setItem(CURRENT_KEY, rec.id)
  document.title = `${rec.name} — Vec`
}

/**
 * URL hash formats (read at startup):
 *   #s=<data>       a share link: the whole graph, compressed
 *   #<id>           older address-bar format (now /g/<id>)
 *   #<id>.<data>    older address-bar format, and #<data> older share links
 */
function parseHash(hash: string): { id?: string; data?: string } {
  if (hash.startsWith('s=')) return { data: hash.slice(2) }
  const dot = hash.indexOf('.')
  if (dot > 0) return { id: hash.slice(0, dot), data: hash.slice(dot + 1) }
  if (/^l[0-9a-z]{4,16}$/.test(hash)) return { id: hash }
  return { data: hash }
}

/**
 * Startup, before the first render: migrate the pre-IndexedDB single document,
 * turn a share link (#s=…) into a new graph, and point old-style URLs at /g/<id>.
 * Which screen shows (home or a graph) is then up to the router.
 */
export async function bootstrap(): Promise<void> {
  const records = await listRecords<SDoc>()
  const hash = location.hash.replace(/^#/, '')
  const link = hash ? parseHash(hash) : {}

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
    if (data) {
      const rec = newRecord('My graph', data)
      await putRecord(rec)
      navigate(graphPath(rec.id), true)
      return
    }
  }

  if (!hash) return
  const own = link.id ? records.find((r) => r.id === link.id) : undefined
  if (own) {
    navigate(graphPath(own.id), true)
    return
  }
  const shared = link.data ? await decodeHash(link.data) : null
  if (shared) {
    const rec = newRecord(await freeName('Shared graph'), shared)
    await putRecord(rec)
    navigate(graphPath(rec.id), true)
    return
  }
  navigate(location.pathname, true) // unreadable hash: drop it
}

/** Open a saved graph in the editor (saving the current one first). False if there is no such graph. */
export async function openRecord(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (useStore.getState().docId === id) return { ok: true }
  await flushSave()
  if (isCloudId(id)) {
    try {
      const g = await getCloudGraph(id)
      showRecord({ id: g.id, name: g.name, createdAt: g.createdAt, updatedAt: g.updatedAt, data: g.data })
      return { ok: true }
    } catch (e) {
      const err = e as CloudError
      return { ok: false, message: err.status === 401 ? 'Sign in to open this cloud graph.' : err.message }
    }
  }
  const rec = await getRecord<SDoc>(id)
  if (!rec) return { ok: false, message: 'That graph isn’t saved in this browser.' }
  showRecord(rec)
  return { ok: true }
}

/** The graph a fresh visit to the editor without an id would continue: last open, else most recent. */
export async function lastGraphId(): Promise<string | null> {
  const records = await listRecords<SDoc>()
  const current = localStorage.getItem(CURRENT_KEY)
  return (records.find((r) => r.id === current) ?? records[0])?.id ?? null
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

let cloudSaveFailed = false

/** What each graph looked like when last loaded or saved: an unchanged graph isn't written again. */
const saved = new Map<string, string>()
const snapshot = (name: string, data: SDoc) => JSON.stringify([name, data])
function remember(id: string, name: string, data: SDoc) {
  saved.set(id, snapshot(name, data))
}

async function saveCurrent() {
  const s = useStore.getState()
  if (!s.docId) return
  const data = serialize(getDoc())
  if (saved.get(s.docId) === snapshot(s.docName, data)) return
  // A last-resort copy of the open graph, wherever it lives.
  localStorage.setItem(BACKUP_KEY, JSON.stringify({ id: s.docId, name: s.docName, data }))
  if (isCloudId(s.docId)) {
    try {
      await updateCloudGraph(s.docId, { name: s.docName, data })
      remember(s.docId, s.docName, data)
      if (cloudSaveFailed) toast.success('Saved to the cloud again', { id: 'cloud-save' })
      cloudSaveFailed = false
    } catch (e) {
      const err = e as CloudError
      if (err.status === 409) {
        // Someone (often an AI agent) changed it at the same moment: theirs wins, show it.
        await reloadCloud(s.docId)
        toast.warning('This graph was just changed elsewhere — showing the latest version. Your last edit wasn’t saved.', {
          id: 'cloud-save',
          duration: 8000,
        })
        return
      }
      cloudSaveFailed = true
      const msg = err.status === 401 ? 'Signed out — changes to this cloud graph aren’t being saved.' : `Not saved: ${err.message}`
      toast.error(msg, { id: 'cloud-save', duration: 10000 })
    }
    return
  }
  const old = await getRecord<SDoc>(s.docId)
  const now = Date.now()
  await putRecord<SDoc>({ id: s.docId, name: s.docName, createdAt: old?.createdAt ?? now, updatedAt: now, data })
  remember(s.docId, s.docName, data)
  useStore.setState((st) => ({ listVersion: st.listVersion + 1 }))
}

/**
 * In the editor the address bar shows `/g/<graph id>`; when the editor switches graphs
 * itself (New, Duplicate, Import…), move the URL along. The content goes into a link only on Share.
 */
function updateUrl() {
  const id = useStore.getState().docId
  if (!id || !graphIdOf(location.pathname)) return
  navigate(graphPath(id))
}

/** Debounced save to IndexedDB whenever the open graph changes. */
// ── live updates of the open cloud graph ──

let applyingRemote = false
let unwatch: (() => void) | null = null

/** Show a newer version of the open cloud graph, keeping line ids so the sidebar doesn't jump. */
function applyRemote(g: CloudGraph) {
  const s = useStore.getState()
  if (s.docId !== g.id) return
  const doc = deserialize(g.data)
  if (!doc) return
  const ids = new Map<string, string>()
  doc.lines.forEach((l, i) => {
    const old = s.lines[i]
    if (old && (old.kind === 'group') === (l.kind === 'group')) ids.set(l.id, old.id)
  })
  const lines = doc.lines.map((l) => ({ ...l, id: ids.get(l.id) ?? l.id, group: l.group && (ids.get(l.group) ?? l.group) }))
  applyingRemote = true
  try {
    useStore.setState({ ...doc, lines, docName: g.name, focusId: lines.some((l) => l.id === s.focusId) ? s.focusId : null })
  } finally {
    applyingRemote = false
  }
  remember(g.id, g.name, serialize(useStore.getState()))
  if (graphIdOf(location.pathname)) document.title = `${g.name} — Vec`
}

async function reloadCloud(id: string) {
  try {
    applyRemote(await getCloudGraph(id))
  } catch {
    /* gone or offline: the next save reports it */
  }
}

/** Remote change: let a pending local save go first (it then gets a conflict and reloads). */
async function onRemoteVersion(id: string, version: number) {
  if (version <= knownVersion(id) || useStore.getState().docId !== id) return
  if (pending) return void flushSave()
  await reloadCloud(id)
}

function watchOpenGraph(id: string) {
  unwatch?.()
  unwatch = null
  if (!id || !isCloudId(id)) return
  unwatch = watchCloudGraph(id, {
    change: (e) => {
      if (e.deleted) {
        toast.error('This graph was deleted elsewhere.', { id: 'cloud-save' })
        return
      }
      if (e.by === 'agent') toast('Updated by an AI agent', { id: 'cloud-agent', duration: 2500 })
      void onRemoteVersion(id, e.version)
    },
    resync: (version) => void onRemoteVersion(id, version),
  })
}

export function startAutosave(): () => void {
  updateUrl()
  watchOpenGraph(useStore.getState().docId)
  // Best effort: write pending edits when the tab goes away.
  addEventListener('pagehide', () => void flushSave())
  return useStore.subscribe((s, prev) => {
    if (s.docId !== prev.docId) {
      // Switched graphs: nothing to save, just point the URL at the new one.
      updateUrl()
      watchOpenGraph(s.docId)
      return
    }
    if (applyingRemote) return
    const changed =
      s.lines !== prev.lines ||
      s.angle !== prev.angle ||
      s.view !== prev.view ||
      s.projection !== prev.projection ||
      s.coords !== prev.coords ||
      s.docName !== prev.docName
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
