// App state: the list of definition lines plus global settings.
// The math results are *derived* from this (see useEvaluation), never stored.

import { create } from 'zustand'
import type { AngleMode } from '@/lang/builtins'

export interface SliderSettings {
  min: number
  max: number
  step: number
}

export interface Line {
  id: string
  text: string
  color: string
  visible: boolean
  slider?: SliderSettings
  /** For matrices: draw where the basis vectors i, j, k go. */
  showBasis?: boolean
}

export type ViewMode = 'auto' | '2d' | '3d'
/** 3D projection. 'ortho' is reached from the view cube or the menu. */
export type Projection = 'persp' | 'ortho'

export interface Doc {
  lines: Line[]
  angle: AngleMode
  view: ViewMode
  projection: Projection
}

// Colors chosen to read well on both light and dark backgrounds.
export const PALETTE = ['#e5484d', '#3e63dd', '#30a46c', '#8e4ec6', '#f76b15', '#12a594', '#d6409f', '#a18072']

/** Color picker presets: vivid row, softer row, deep row. */
export const PRESETS = [
  '#e5484d', '#f76b15', '#ffc53d', '#30a46c', '#12a594', '#0090ff', '#3e63dd', '#8e4ec6',
  '#d6409f', '#e54666', '#ffa057', '#8db654', '#00a2c7', '#6e56cf', '#ab4aba', '#a18072',
  '#ce2c31', '#cc4e00', '#978365', '#218358', '#0d74ce', '#5b5bd6', '#8b8d98', '#60646c',
]

let counter = 0
export const newId = () => `l${Date.now().toString(36)}${(counter++).toString(36)}`

/** Pick the palette color used least so far, so new lines get distinct colors. */
function nextColor(lines: Line[]): string {
  const used = new Map(PALETTE.map((c) => [c, 0]))
  for (const l of lines) if (used.has(l.color)) used.set(l.color, used.get(l.color)! + 1)
  let best = PALETTE[0]
  for (const c of PALETTE) if (used.get(c)! < used.get(best)!) best = c
  return best
}

export function makeLines(texts: string[]): Line[] {
  const lines: Line[] = []
  for (const text of texts) lines.push({ id: newId(), text, color: nextColor(lines), visible: true })
  return lines
}

interface Store extends Doc {
  /** The saved graph being edited (IndexedDB record id) and its display name. */
  docId: string
  docName: string
  /** Bumped whenever the saved-graph list changes, so lists can refetch. */
  listVersion: number
  /** Line that should grab keyboard focus (set after insertions/deletions). */
  focusId: string | null
  focusCaret: 'start' | 'end'
  setDoc: (doc: Doc) => void
  setText: (id: string, text: string) => void
  insertAfter: (id: string | null, text?: string) => string
  remove: (id: string) => void
  move: (from: number, to: number) => void
  patch: (id: string, p: Partial<Line>) => void
  setAngle: (a: AngleMode) => void
  setView: (v: ViewMode) => void
  setProjection: (p: Projection) => void
  duplicate: (id: string) => void
  focus: (id: string | null, caret?: 'start' | 'end') => void
}

export const useStore = create<Store>((set, get) => ({
  lines: [],
  angle: 'deg',
  view: 'auto',
  projection: 'persp',
  docId: '',
  docName: '',
  listVersion: 0,
  focusId: null,
  focusCaret: 'end',

  setDoc: (doc) => set({ ...doc, focusId: null }),

  setText: (id, text) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, text } : l)) })),

  insertAfter: (id, text = '') => {
    const lines = get().lines
    const line: Line = { id: newId(), text, color: nextColor(lines), visible: true }
    const i = id === null ? lines.length - 1 : lines.findIndex((l) => l.id === id)
    const next = [...lines]
    next.splice(i + 1, 0, line)
    set({ lines: next, focusId: line.id, focusCaret: 'end' })
    return line.id
  },

  remove: (id) =>
    set((s) => {
      const i = s.lines.findIndex((l) => l.id === id)
      const lines = s.lines.filter((l) => l.id !== id)
      const neighbour = lines[Math.max(0, i - 1)]
      return { lines, focusId: neighbour?.id ?? null, focusCaret: 'end' }
    }),

  move: (from, to) =>
    set((s) => {
      const lines = [...s.lines]
      const [l] = lines.splice(from, 1)
      lines.splice(to, 0, l)
      return { lines }
    }),

  patch: (id, p) => set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, ...p } : l)) })),
  setAngle: (angle) => set({ angle }),
  setView: (view) => set({ view }),
  setProjection: (projection) => set({ projection }),
  duplicate: (id) =>
    set((s) => {
      const i = s.lines.findIndex((l) => l.id === id)
      if (i < 0) return {}
      const src = s.lines[i]
      // Rename `name = …` to an unused name so the copy doesn't collide.
      const m = /^(\s*)([\p{L}_][\p{L}\p{N}_']*)(\s*(?:\([^)]*\))?\s*=)/u.exec(src.text)
      const text = m ? src.text.replace(m[0], `${m[1]}${uniqueName(s.lines, m[2].replace(/\d+$/, ''))}${m[3]}`) : src.text
      const copy: Line = { ...src, id: newId(), text, color: nextColor(s.lines) }
      const lines = [...s.lines]
      lines.splice(i + 1, 0, copy)
      return { lines, focusId: copy.id, focusCaret: 'end' as const }
    }),
  focus: (focusId, focusCaret = 'end') => set({ focusId, focusCaret }),
}))

export const getDoc = (): Doc => {
  const { lines, angle, view, projection } = useStore.getState()
  return { lines, angle, view, projection }
}

/** Names defined by `name = …` and `name(params) = …` lines. */
export function definedNames(lines: Line[]): Set<string> {
  const out = new Set<string>()
  for (const l of lines) {
    const m = /^\s*([\p{L}_][\p{L}\p{N}_']*)\s*(?:\([^)]*\))?\s*=/u.exec(l.text)
    if (m) out.add(m[1])
  }
  return out
}

/** First free name of the form base1, base2, … */
export function uniqueName(lines: Line[], base: string): string {
  const used = definedNames(lines)
  for (let i = 1; ; i++) if (!used.has(`${base}${i}`)) return `${base}${i}`
}
