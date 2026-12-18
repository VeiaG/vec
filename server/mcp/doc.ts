// A graph as an agent sees and edits it: numbered lines with their computed values or
// errors. Converts to and from the stored compact format (SDoc, see src/state/persist.ts).
// Imports the app's own evaluator, so values and errors match the editor exactly.

import type { Ctx } from '../../src/lang/builtins.ts'
import { evaluateDocument } from '../../src/lang/evaluate.ts'
import { formatValue } from '../../src/lang/format.ts'
import { spaceDim, typeName } from '../../src/lang/values.ts'

/** Stored line (SDoc). */
export interface SLine {
  t: string
  c?: string
  h?: 1
  s?: [number, number, number]
  b?: 1
  k?: 'g'
  x?: 1
  g?: number
}
export interface SDoc {
  v: 1
  l: SLine[]
  a?: 'rad'
  m?: '2d' | '3d'
  p?: 'ortho'
}

/** Editable line: group membership is a reference, so inserting and deleting keeps it right. */
export interface Line {
  t: string
  c?: string
  h?: 1
  s?: [number, number, number]
  b?: 1
  k?: 'g'
  x?: 1
  group: Line | null
}

export interface Doc {
  lines: Line[]
  angle: 'deg' | 'rad'
  view: 'auto' | '2d' | '3d'
  projection: 'persp' | 'ortho'
}

export const PALETTE = ['#e5484d', '#3e63dd', '#30a46c', '#8e4ec6', '#f76b15', '#12a594', '#d6409f', '#a18072']

export function fromStored(d: SDoc): Doc {
  const lines: Line[] = d.l.map(({ g: _g, ...rest }) => ({ ...rest, group: null }))
  d.l.forEach((s, i) => {
    if (s.g !== undefined && d.l[s.g]?.k === 'g') lines[i].group = lines[s.g]
  })
  return { lines, angle: d.a === 'rad' ? 'rad' : 'deg', view: d.m ?? 'auto', projection: d.p === 'ortho' ? 'ortho' : 'persp' }
}

export function toStored(doc: Doc): SDoc {
  // A group's lines sit right after its header: keep that order whatever the edits did.
  const ordered: Line[] = []
  for (const l of doc.lines) {
    if (l.group && doc.lines.includes(l.group)) continue
    l.group = null
    ordered.push(l)
    if (l.k === 'g') ordered.push(...doc.lines.filter((m) => m.group === l))
  }
  doc.lines = ordered
  const out: SDoc = {
    v: 1,
    l: ordered.map(({ group, ...rest }) => {
      const s: SLine = { ...rest }
      if (group) s.g = ordered.indexOf(group)
      return s
    }),
  }
  if (doc.angle === 'rad') out.a = 'rad'
  if (doc.view !== 'auto') out.m = doc.view
  if (doc.projection === 'ortho') out.p = 'ortho'
  return out
}

/** The palette color used least so far (what the editor picks for a new line). */
export function nextColor(lines: Line[]): string {
  const used = new Map(PALETTE.map((c) => [c, 0]))
  for (const l of lines) if (l.c && used.has(l.c)) used.set(l.c, used.get(l.c)! + 1)
  let best = PALETTE[0]
  for (const c of PALETTE) if (used.get(c)! < used.get(best)!) best = c
  return best
}

export interface LineReport {
  line: number
  text: string
  kind: 'definition' | 'group' | 'note'
  group?: string
  color?: string
  hidden?: true
  name?: string
  value?: string
  type?: string
  error?: string
  /** Undefined names the line uses (the editor offers sliders for them). */
  missing?: string[]
}

/** Evaluate every line the way the editor does. */
export function report(doc: Doc): LineReport[] {
  const ids = doc.lines.map((_, i) => `l${i}`)
  const res = evaluateDocument(
    doc.lines.flatMap((l, i) => (l.k === 'g' ? [] : [{ id: ids[i], text: l.t }])),
    { angle: doc.angle } as Ctx,
  )
  return doc.lines.map((l, i) => {
    const r: LineReport = { line: i + 1, text: l.t, kind: l.k === 'g' ? 'group' : 'definition' }
    if (l.group) r.group = l.group.t
    if (l.h) r.hidden = true
    if (l.k === 'g') return r
    r.color = l.c
    const lr = res.lines.get(ids[i])
    if (!lr || lr.isNote) {
      r.kind = 'note'
      return r
    }
    if (lr.name) r.name = lr.fn ? `${lr.name}(${lr.fn.params.join(', ')})` : lr.name
    if (lr.error) r.error = lr.error
    else if (lr.value) {
      r.value = formatValue(lr.value)
      const drawn = spaceDim(lr.value) > 0 && (lr.value.kind !== 'matrix' || !!l.b)
      r.type = typeName(lr.value) + (drawn ? (l.h ? ' (hidden)' : ' (drawn)') : '')
    } else if (lr.fn) r.type = 'a function'
    if (lr.missing?.length) r.missing = lr.missing
    return r
  })
}

/** Compact text listing, easy for a model to read. */
export function listing(name: string, id: string, doc: Doc): string {
  const rows = report(doc)
  const errors = rows.filter((r) => r.error).length
  const head = [
    `Graph “${name}” (id ${id}) — ${rows.length} lines${errors ? `, ${errors} with errors` : ''}`,
    `Settings: angles in ${doc.angle === 'deg' ? 'degrees' : 'radians'}, view ${doc.view}, ${doc.projection === 'ortho' ? 'orthographic' : 'perspective'} projection`,
    '',
  ]
  const body = rows.map((r) => {
    const n = String(r.line).padStart(3)
    const indent = r.group ? '    ' : ''
    if (r.kind === 'group') return `${n}  [group] ${r.text}${r.hidden ? '  (hidden)' : ''}`
    let out = `${n}  ${indent}${r.text || '(empty)'}`
    if (r.error) out += `\n       ${indent}✗ ${r.error}`
    else if (r.value !== undefined && r.kind === 'definition') out += `\n       ${indent}= ${r.value}  · ${r.type}`
    else if (r.type) out += `\n       ${indent}· ${r.type}`
    if (r.missing?.length) out += `\n       ${indent}? undefined: ${r.missing.join(', ')}`
    const flags = [r.color, r.hidden ? 'hidden' : ''].filter(Boolean).join(', ')
    if (flags && r.kind === 'definition') out += `  [${flags}]`
    return out
  })
  return [...head, ...body].join('\n')
}
