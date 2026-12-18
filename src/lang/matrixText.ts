// Text ⇄ table for matrix literals, so a line like `M = [[1, cos(a)], [0, 1]]`
// can be edited cell by cell while the line text stays the source of truth.

import { parseLine } from './parser'

export interface MatrixText {
  /** Everything before the literal: `M = ` (or '' for a bare literal). */
  prefix: string
  /** Source text of every entry, row by row. */
  cells: string[][]
}

/**
 * If the line's right-hand side is exactly a matrix literal, split it into the
 * source text of its entries (entries may be expressions: `cos(a)`, `2*k`).
 * Function definitions and anything else return null.
 */
export function matrixCells(text: string): MatrixText | null {
  let parsed
  try {
    parsed = parseLine(text)
  } catch {
    return null
  }
  if (parsed.params || parsed.expr.type !== 'matrix') return null
  const m = /^\s*[\p{L}_][\p{L}\p{N}_']*\s*=\s*/u.exec(text)
  const prefix = parsed.name && m ? m[0] : ''
  const cells = splitLiteral(text.slice(prefix.length).trim())
  // The parser already accepted it; this only guards against a mismatch in the splitter.
  const rows = parsed.expr.rows
  if (!cells || cells.length !== rows.length || cells.some((r, i) => r.length !== rows[i].length)) return null
  // Ragged rows are an error the evaluator reports; a table can't show them.
  if (cells.some((r) => r.length !== cells[0].length || r.length === 0)) return null
  return { prefix, cells }
}

/** `[[a, b], [c, d]]` → [['a', 'b'], ['c', 'd']], tracking nested () and [] inside entries. */
function splitLiteral(s: string): string[][] | null {
  if (!s.startsWith('[') || !s.endsWith(']')) return null
  const rows: string[][] = []
  let row: string[] | null = null
  let cell = ''
  let depth = 0
  for (const ch of s) {
    if (ch === '[' || ch === '(') {
      depth++
      if (depth === 1) continue
      if (depth === 2 && ch === '[') {
        row = []
        cell = ''
        continue
      }
    } else if (ch === ']' || ch === ')') {
      depth--
      if (depth === 0) continue
      if (depth === 1 && ch === ']' && row) {
        row.push(cell.trim())
        rows.push(row)
        row = null
        continue
      }
    } else if (ch === ',' && depth === 2) {
      row?.push(cell.trim())
      cell = ''
      continue
    }
    if (depth >= 2) cell += ch
  }
  return rows
}

/** Write cells back as a literal; empty cells become 0 only when `fillEmpty` is set. */
export function serializeMatrix({ prefix, cells }: MatrixText, fillEmpty = false): string {
  const cell = (c: string) => (fillEmpty && c.trim() === '' ? '0' : c.trim())
  return `${prefix}[${cells.map((r) => `[${r.map(cell).join(', ')}]`).join(', ')}]`
}

/** A matrix of numbers as literal text, rounded to 6 decimals (no -0). */
export function matrixLiteral(m: number[][]): string {
  const num = (x: number) => {
    const r = Number(x.toFixed(6))
    return String(Object.is(r, -0) ? 0 : r)
  }
  return `[${m.map((r) => `[${r.map(num).join(', ')}]`).join(', ')}]`
}

/** n×m matrix text: identity on the diagonal, zeros elsewhere. */
export function identityCells(rows: number, cols: number): string[][] {
  return Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === j ? '1' : '0')))
}

/** Whether a cell's text is a plain number (no need to show its computed value). */
export const isPlainNumber = (s: string) => /^\s*-?(\d+\.?\d*|\.\d+)(e-?\d+)?\s*$/i.test(s)
