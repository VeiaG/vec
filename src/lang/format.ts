// Display formatting: numbers rounded to 3 decimals, no "-0".

import type { Value } from './values'

export function fmt(x: number): string {
  if (!Number.isFinite(x)) return String(x)
  const r = Math.round(x * 1000) / 1000
  return Object.is(r, -0) || r === 0 ? '0' : String(r)
}

export const fmtVec = (c: number[]) => `(${c.map(fmt).join(', ')})`

/** One-line text for a value (used for hover tooltips and compact display). */
export function formatValue(v: Value): string {
  switch (v.kind) {
    case 'scalar':
      return fmt(v.v)
    case 'vector':
      return v.dir ? `dir${fmtVec(v.c)}` : fmtVec(v.c)
    case 'point':
      return `point${fmtVec(v.c)}`
    case 'arrow':
      return `${fmtVec(v.v)} at ${fmtVec(v.from)}`
    case 'matrix':
      return `[${v.m.map((r) => `[${r.map(fmt).join(', ')}]`).join(', ')}]`
    case 'plane': {
      const vars = ['x', 'y', 'z']
      const terms = v.n
        .map((k, i) => (Math.abs(k) < 5e-4 ? '' : `${fmt(k)}${vars[i]}`))
        .filter(Boolean)
        .join(' + ')
        .replace(/\+ -/g, '− ')
      const d = Math.abs(v.d) < 5e-4 ? '' : v.d > 0 ? ` + ${fmt(v.d)}` : ` − ${fmt(-v.d)}`
      return `${terms || '0'}${d} = 0`
    }
    case 'segment':
      return `${fmtVec(v.a)} → ${fmtVec(v.b)}`
    case 'none':
      return `none — ${v.reason}`
  }
}
