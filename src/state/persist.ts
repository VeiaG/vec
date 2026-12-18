// Persistence: localStorage + a compressed copy of the document in the URL hash,
// so the address bar is always a shareable link.

import { getDoc, makeLines, PALETTE, useStore, newId, type Doc, type Line } from './store'
import { EXAMPLES } from './examples'

const KEY = 'vector-playground:v1'

// Compact serialized form (short keys keep URLs small).
interface SLine {
  t: string
  c?: string
  h?: 1
  s?: [number, number, number]
  b?: 1
}
interface SDoc {
  v: 1
  l: SLine[]
  a?: 'rad'
  m?: '2d' | '3d'
  p?: 'ortho'
}

function serialize(doc: Doc): SDoc {
  return {
    v: 1,
    l: doc.lines.map((l) => {
      const s: SLine = { t: l.text, c: l.color }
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

function deserialize(raw: unknown): Doc | null {
  const d = raw as SDoc
  if (!d || d.v !== 1 || !Array.isArray(d.l)) return null
  const lines: Line[] = d.l
    .filter((s) => typeof s?.t === 'string')
    .map((s, i) => ({
      id: newId(),
      text: s.t,
      color: typeof s.c === 'string' && /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : PALETTE[i % PALETTE.length],
      visible: !s.h,
      ...(Array.isArray(s.s) && s.s.every(Number.isFinite) ? { slider: { min: s.s[0], max: s.s[1], step: s.s[2] } } : {}),
      ...(s.b ? { showBasis: true } : {}),
    }))
  return { lines, angle: d.a === 'rad' ? 'rad' : 'deg', view: d.m === '2d' || d.m === '3d' ? d.m : 'auto', projection: d.p === 'ortho' ? 'ortho' : 'persp' }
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

export async function decodeDoc(hash: string): Promise<Doc | null> {
  try {
    const bytes = await pipe(fromB64url(hash), new DecompressionStream('deflate-raw'))
    return deserialize(JSON.parse(new TextDecoder().decode(bytes)))
  } catch {
    return null
  }
}

/** Load: URL hash first (shared link), then localStorage, then the default example. */
export async function loadInitialDoc(): Promise<Doc> {
  const hash = location.hash.replace(/^#/, '')
  if (hash) {
    const d = await decodeDoc(hash)
    if (d) return d
  }
  try {
    const raw = localStorage.getItem(KEY)
    const d = raw ? deserialize(JSON.parse(raw)) : null
    if (d) return d
  } catch {
    /* corrupted storage — fall through */
  }
  return { lines: makeLines(EXAMPLES[0].lines), angle: 'deg', view: 'auto', projection: 'persp' }
}

let timer: number | undefined

/** Save to localStorage and mirror into the URL hash, debounced. */
export function startAutosave(): () => void {
  const save = async () => {
    const doc = getDoc()
    localStorage.setItem(KEY, JSON.stringify(serialize(doc)))
    const hash = await encodeDoc(doc)
    history.replaceState(null, '', `#${hash}`)
  }
  const unsub = useStore.subscribe((s, prev) => {
    if (s.lines === prev.lines && s.angle === prev.angle && s.view === prev.view && s.projection === prev.projection) return
    clearTimeout(timer)
    timer = window.setTimeout(save, 250)
  })
  return unsub
}

export async function shareUrl(): Promise<string> {
  const hash = await encodeDoc(getDoc())
  history.replaceState(null, '', `#${hash}`)
  return location.href
}
