// Runtime values produced by evaluating expressions.

export type Value =
  | { kind: 'scalar'; v: number }
  /** A free vector. `dir` marks dir(v): a direction that ignores translation (w = 0). */
  | { kind: 'vector'; c: number[]; dir?: boolean }
  | { kind: 'point'; c: number[] }
  /** A vector drawn from a base point. */
  | { kind: 'arrow'; from: number[]; v: number[] }
  | { kind: 'matrix'; m: number[][] }
  /** n·P + d = 0 — a plane in 3D, a line in 2D. */
  | { kind: 'plane'; n: number[]; d: number }
  | { kind: 'segment'; a: number[]; b: number[] }
  /** A well-defined "no result", e.g. a segment that misses a plane. */
  | { kind: 'none'; reason: string }
  /** Text, from "…" or `…${expr}…`. */
  | { kind: 'text'; s: string }
  /** Text drawn at a position in space: label(P, "…"). */
  | { kind: 'label'; at: number[]; s: string; place: LabelPlace }

export type Kind = Value['kind']

/** Where label text sits relative to its point. */
export const LABEL_PLACES = ['right', 'left', 'above', 'below', 'center'] as const
export type LabelPlace = (typeof LABEL_PLACES)[number]

export class EvalError extends Error {}

export const scalar = (v: number): Value => ({ kind: 'scalar', v })
export const vector = (c: number[], dir = false): Value => (dir ? { kind: 'vector', c, dir } : { kind: 'vector', c })
export const point = (c: number[]): Value => ({ kind: 'point', c })
export const matrix = (m: number[][]): Value => ({ kind: 'matrix', m })

/** Human name of a value's type, used in error messages ("a 3D vector", "a 2×3 matrix"). */
export function typeName(v: Value): string {
  switch (v.kind) {
    case 'scalar':
      return 'a number'
    case 'vector':
      return `a ${v.c.length}D ${v.dir ? 'direction' : 'vector'}`
    case 'point':
      return `a ${v.c.length}D point`
    case 'arrow':
      return `a ${v.v.length}D arrow`
    case 'matrix':
      return `a ${v.m.length}×${v.m[0]?.length ?? 0} matrix`
    case 'plane':
      return v.n.length === 2 ? 'a line' : 'a plane'
    case 'segment':
      return 'a segment'
    case 'none':
      return 'nothing'
    case 'text':
      return 'text'
    case 'label':
      return 'a label'
  }
}

/** Dimension of the space an object lives in (for 2D/3D auto-detection). 0 = not drawable. */
export function spaceDim(v: Value): number {
  switch (v.kind) {
    case 'vector':
    case 'point':
      return v.c.length
    case 'arrow':
      return v.v.length
    case 'plane':
      return v.n.length
    case 'segment':
      return v.a.length
    case 'label':
      return v.at.length
    case 'matrix': {
      const r = v.m.length
      const c = v.m[0].length
      if (r === 2 && c === 2) return 2
      if ((r === 3 || r === 4) && c === r) return 3
      return 0
    }
    default:
      return 0
  }
}

/** Every number inside a value — used to reject NaN / Infinity results. */
export function numbersOf(v: Value): number[] {
  switch (v.kind) {
    case 'scalar':
      return [v.v]
    case 'vector':
    case 'point':
      return v.c
    case 'arrow':
      return [...v.from, ...v.v]
    case 'matrix':
      return v.m.flat()
    case 'plane':
      return [...v.n, v.d]
    case 'segment':
      return [...v.a, ...v.b]
    case 'label':
      return v.at
    case 'none':
    case 'text':
      return []
  }
}
