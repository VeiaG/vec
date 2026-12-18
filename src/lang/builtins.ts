// Built-in functions and constants available in expressions.

import * as M from '@/math'
import { applyMatrix } from './ops'
import { toText } from './format'
import { EvalError, LABEL_PLACES, matrix, point, scalar, typeName, vector, type LabelPlace, type Value } from './values'

export type AngleMode = 'deg' | 'rad'

export interface Ctx {
  angle: AngleMode
}

type Fn = (args: Value[], ctx: Ctx) => Value

interface Builtin {
  fn: Fn
  /** Allowed argument counts, e.g. [1] or [2, 3]; undefined = any ≥ 1. */
  arity?: number[]
  sig: string
  doc: string
}

export const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, π: Math.PI }

const toRad = (x: number, ctx: Ctx) => (ctx.angle === 'deg' ? (x * Math.PI) / 180 : x)
const fromRad = (x: number, ctx: Ctx) => (ctx.angle === 'deg' ? (x * 180) / Math.PI : x)

// ── argument helpers ──

function num(v: Value, fn: string, i: number): number {
  if (v.kind !== 'scalar') throw new EvalError(`${fn}: argument ${i + 1} must be a number, got ${typeName(v)}`)
  return v.v
}

/** Components of a vector-like argument (vector, point or dir). */
function comps(v: Value, fn: string, i: number): number[] {
  if (v.kind === 'vector' || v.kind === 'point') return v.c
  throw new EvalError(`${fn}: argument ${i + 1} must be a vector or point, got ${typeName(v)}`)
}

function mat(v: Value, fn: string, i: number): number[][] {
  if (v.kind !== 'matrix') throw new EvalError(`${fn}: argument ${i + 1} must be a matrix, got ${typeName(v)}`)
  return v.m
}

function sameDims(a: number[], b: number[], fn: string) {
  if (a.length !== b.length) throw new EvalError(`${fn}: dimension mismatch (${a.length}D and ${b.length}D)`)
}

function dims23(c: number[], fn: string) {
  if (c.length !== 2 && c.length !== 3) throw new EvalError(`${fn}: needs 2D or 3D (got ${c.length}D)`)
}

/** Components from either separate numbers `f(1,2,3)` or a single vector `f(v)`. */
function spread(args: Value[], fn: string): number[] {
  if (args.length === 1 && (args[0].kind === 'vector' || args[0].kind === 'point')) return args[0].c
  return args.map((a, i) => num(a, fn, i))
}

const scalarFn = (f: (x: number, ctx: Ctx) => number, name: string): Fn => (args, ctx) => scalar(f(num(args[0], name, 0), ctx))

// ── the table ──

export const BUILTINS: Record<string, Builtin> = {
  // constructors
  point: {
    sig: 'point(x, y[, z]) · point(v)',
    doc: 'A point, drawn as a dot.',
    fn: (a) => {
      const c = spread(a, 'point')
      dims23(c, 'point')
      return point(c)
    },
  },
  label: {
    sig: 'label(P, text[, place])',
    doc: 'Text drawn next to a point (no dot). place: "right" (default), "left", "above", "below" or "center". Build the text with + or a template: `|v| = ${length(v)}`.',
    arity: [2, 3],
    fn: (a) => {
      const at = comps(a[0], 'label', 0)
      dims23(at, 'label')
      let place: LabelPlace = 'right'
      if (a[2]) {
        const p = a[2].kind === 'text' ? a[2].s : ''
        if (!(LABEL_PLACES as readonly string[]).includes(p)) {
          throw new EvalError(`label: place must be one of ${LABEL_PLACES.map((x) => `"${x}"`).join(', ')}`)
        }
        place = p as LabelPlace
      }
      return { kind: 'label', at, s: toText(a[1]), place }
    },
  },
  vec: {
    sig: 'vec(P)',
    doc: 'The position vector of a point.',
    arity: [1],
    fn: (a) => vector([...comps(a[0], 'vec', 0)]),
  },
  dir: {
    sig: 'dir(v)',
    doc: 'A direction: matrices apply it with w = 0, so translations are ignored.',
    arity: [1],
    fn: (a) => vector(comps(a[0], 'dir', 0), true),
  },
  arrow: {
    sig: 'arrow(P, v)',
    doc: 'Vector v drawn starting at point P.',
    arity: [2],
    fn: (a) => {
      const from = comps(a[0], 'arrow', 0)
      const v = comps(a[1], 'arrow', 1)
      sameDims(from, v, 'arrow')
      dims23(v, 'arrow')
      return { kind: 'arrow', from, v }
    },
  },
  segment: {
    sig: 'segment(A, B)',
    doc: 'Line segment between two points.',
    arity: [2],
    fn: (a) => {
      const A = comps(a[0], 'segment', 0)
      const B = comps(a[1], 'segment', 1)
      sameDims(A, B, 'segment')
      dims23(A, 'segment')
      return { kind: 'segment', a: A, b: B }
    },
  },
  plane: {
    sig: 'plane(N, offset) · plane(N, P)',
    doc: 'Plane dot(N, X) + offset = 0 (a line when N is 2D). With a point P, the plane through P.',
    arity: [2],
    fn: (a) => makePlane(a, 'plane'),
  },
  line: {
    sig: 'line(N, offset) · line(N, P)',
    doc: '2D line dot(N, X) + offset = 0 — same as plane() with a 2D normal.',
    arity: [2],
    fn: (a) => makePlane(a, 'line'),
  },

  // vector operations
  dot: {
    sig: 'dot(a, b)',
    doc: 'Dot product a·b = |a||b|cos θ.',
    arity: [2],
    fn: (a) => {
      const x = comps(a[0], 'dot', 0)
      const y = comps(a[1], 'dot', 1)
      sameDims(x, y, 'dot')
      return scalar(M.dot(x, y))
    },
  },
  cross: {
    sig: 'cross(a, b)',
    doc: 'Cross product (3D → vector perpendicular to both; 2D → signed area).',
    arity: [2],
    fn: (a) => {
      const x = comps(a[0], 'cross', 0)
      const y = comps(a[1], 'cross', 1)
      sameDims(x, y, 'cross')
      if (x.length === 2) return scalar(M.cross2(x, y))
      return vector(M.cross(x, y))
    },
  },
  normalize: {
    sig: 'normalize(v)',
    doc: 'Unit vector in the direction of v.',
    arity: [1],
    fn: (a) => {
      if (a[0].kind === 'arrow') return { kind: 'arrow', from: a[0].from, v: M.normalize(a[0].v) }
      return vector(M.normalize(comps(a[0], 'normalize', 0)))
    },
  },
  length: {
    sig: 'length(v)',
    doc: 'Euclidean length |v| (also of an arrow or segment).',
    arity: [1],
    fn: (a) => {
      const v = a[0]
      if (v.kind === 'arrow') return scalar(M.length(v.v))
      if (v.kind === 'segment') return scalar(M.length(M.sub(v.b, v.a)))
      if (v.kind === 'scalar') return scalar(Math.abs(v.v))
      return scalar(M.length(comps(v, 'length', 0)))
    },
  },
  distance: {
    sig: 'distance(A, B)',
    doc: 'Distance between two points.',
    arity: [2],
    fn: (a) => {
      const x = comps(a[0], 'distance', 0)
      const y = comps(a[1], 'distance', 1)
      sameDims(x, y, 'distance')
      return scalar(M.length(M.sub(x, y)))
    },
  },
  angle: {
    sig: 'angle(a, b)',
    doc: 'Angle between two vectors (in the current angle unit).',
    arity: [2],
    fn: (a, ctx) => {
      const x = comps(a[0], 'angle', 0)
      const y = comps(a[1], 'angle', 1)
      sameDims(x, y, 'angle')
      return scalar(fromRad(M.angleBetween(x, y), ctx))
    },
  },
  mul: {
    sig: 'mul(a, b)',
    doc: 'Element-wise product of two vectors or two matrices.',
    arity: [2],
    fn: (a) => {
      if (a[0].kind === 'matrix' && a[1].kind === 'matrix') return matrix(M.matMulElem(a[0].m, a[1].m))
      const x = comps(a[0], 'mul', 0)
      const y = comps(a[1], 'mul', 1)
      sameDims(x, y, 'mul')
      return vector(M.mul(x, y))
    },
  },
  project: {
    sig: 'project(v, onto)',
    doc: 'Projection of v onto a vector: (v·u / u·u) u.',
    arity: [2],
    fn: (a) => {
      const v = comps(a[0], 'project', 0)
      const u = comps(a[1], 'project', 1)
      sameDims(v, u, 'project')
      return vector(M.project(v, u))
    },
  },
  reflect: {
    sig: 'reflect(v, normal | plane)',
    doc: 'Mirror v across the plane/line through the origin with that normal. A point reflected in a plane uses the real plane (offset included); vectors only flip direction.',
    arity: [2],
    fn: (a) => {
      const v = comps(a[0], 'reflect', 0)
      const n = a[1].kind === 'plane' ? a[1].n : comps(a[1], 'reflect', 1)
      sameDims(v, n, 'reflect')
      if (a[0].kind === 'point' && a[1].kind === 'plane') {
        // P' = P − 2 (N·P + d) / |N|² · N
        const k = (2 * (M.dot(n, v) + a[1].d)) / M.dot(n, n)
        return point(M.sub(v, M.scale(n, k)))
      }
      const r = M.reflect(v, n)
      return a[0].kind === 'point' ? point(r) : vector(r)
    },
  },

  // planes
  signedDistance: {
    sig: 'signedDistance(plane, P)',
    doc: '(N·P + offset) / |N| — positive on the side N points to.',
    arity: [2],
    fn: (a) => {
      const pl = asPlane(a[0], 'signedDistance')
      const p = comps(a[1], 'signedDistance', 1)
      sameDims(pl.n, p, 'signedDistance')
      return scalar(M.signedDistance(pl, p))
    },
  },
  intersect: {
    sig: 'intersect(segment, plane)',
    doc: 'Point where a segment crosses a plane (or a 2D line).',
    arity: [2],
    fn: (a) => {
      let [s, p] = a
      if (s.kind === 'plane' && p.kind === 'segment') [s, p] = [p, s]
      if (s.kind !== 'segment') throw new EvalError(`intersect: expected a segment and a plane, got ${typeName(a[0])} and ${typeName(a[1])}`)
      const pl = asPlane(p, 'intersect')
      sameDims(s.a, pl.n, 'intersect')
      const hit = M.intersectSegmentPlane(s.a, s.b, pl)
      return hit ? point(hit) : { kind: 'none', reason: 'the segment does not reach the plane' }
    },
  },

  // matrices
  transpose: { sig: 'transpose(M)', doc: 'Swap rows and columns.', arity: [1], fn: (a) => matrix(M.transpose(mat(a[0], 'transpose', 0))) },
  inverse: { sig: 'inverse(M)', doc: 'Matrix inverse M⁻¹ (M⁻¹M = I).', arity: [1], fn: (a) => matrix(M.inverse(mat(a[0], 'inverse', 0))) },
  det: { sig: 'det(M)', doc: 'Determinant: signed volume scale factor.', arity: [1], fn: (a) => scalar(M.det(mat(a[0], 'det', 0))) },
  identity: { sig: 'identity(n)', doc: 'n×n identity matrix.', arity: [1], fn: (a) => matrix(M.identity(num(a[0], 'identity', 0))) },
  rotX: { sig: 'rotX(angle)', doc: '3×3 rotation about the X axis.', arity: [1], fn: (a, c) => matrix(M.rotX(toRad(num(a[0], 'rotX', 0), c))) },
  rotY: { sig: 'rotY(angle)', doc: '3×3 rotation about the Y axis.', arity: [1], fn: (a, c) => matrix(M.rotY(toRad(num(a[0], 'rotY', 0), c))) },
  rotZ: { sig: 'rotZ(angle)', doc: '3×3 rotation about the Z axis.', arity: [1], fn: (a, c) => matrix(M.rotZ(toRad(num(a[0], 'rotZ', 0), c))) },
  rot: { sig: 'rot(angle)', doc: '2×2 rotation (counter-clockwise).', arity: [1], fn: (a, c) => matrix(M.rot2(toRad(num(a[0], 'rot', 0), c))) },
  scale: {
    sig: 'scale(sx, sy[, sz])',
    doc: 'Diagonal scale matrix (2×2 or 3×3).',
    fn: (a) => {
      const s = spread(a, 'scale')
      dims23(s, 'scale')
      return matrix(M.scaleMat(s))
    },
  },
  translate: {
    sig: 'translate(tx, ty[, tz])',
    doc: 'Homogeneous translation (3×3 for 2D, 4×4 for 3D). Applies to points/vectors, not dir(v).',
    fn: (a) => {
      const t = spread(a, 'translate')
      dims23(t, 'translate')
      return matrix(M.translateMat(t))
    },
  },
  apply: {
    sig: 'apply(M, v)',
    doc: 'Same as M * v.',
    arity: [2],
    fn: (a) => {
      const m = mat(a[0], 'apply', 0)
      const v = a[1]
      if (v.kind === 'point') return point(applyMatrix(m, v.c, false))
      if (v.kind === 'vector') return vector(applyMatrix(m, v.c, !!v.dir), v.dir)
      throw new EvalError(`apply: argument 2 must be a vector or point, got ${typeName(v)}`)
    },
  },

  // scalar math
  sin: { sig: 'sin(x)', doc: 'Sine.', arity: [1], fn: scalarFn((x, c) => Math.sin(toRad(x, c)), 'sin') },
  cos: { sig: 'cos(x)', doc: 'Cosine.', arity: [1], fn: scalarFn((x, c) => Math.cos(toRad(x, c)), 'cos') },
  tan: { sig: 'tan(x)', doc: 'Tangent.', arity: [1], fn: scalarFn((x, c) => Math.tan(toRad(x, c)), 'tan') },
  asin: { sig: 'asin(x)', doc: 'Inverse sine.', arity: [1], fn: scalarFn((x, c) => fromRad(Math.asin(x), c), 'asin') },
  acos: { sig: 'acos(x)', doc: 'Inverse cosine.', arity: [1], fn: scalarFn((x, c) => fromRad(Math.acos(x), c), 'acos') },
  atan: { sig: 'atan(x)', doc: 'Inverse tangent.', arity: [1], fn: scalarFn((x, c) => fromRad(Math.atan(x), c), 'atan') },
  atan2: {
    sig: 'atan2(y, x)',
    doc: 'Angle of the point (x, y).',
    arity: [2],
    fn: (a, c) => scalar(fromRad(Math.atan2(num(a[0], 'atan2', 0), num(a[1], 'atan2', 1)), c)),
  },
  sqrt: { sig: 'sqrt(x)', doc: 'Square root.', arity: [1], fn: scalarFn(Math.sqrt, 'sqrt') },
  abs: { sig: 'abs(x)', doc: 'Absolute value.', arity: [1], fn: scalarFn(Math.abs, 'abs') },
  exp: { sig: 'exp(x)', doc: 'eˣ.', arity: [1], fn: scalarFn(Math.exp, 'exp') },
  ln: { sig: 'ln(x)', doc: 'Natural logarithm.', arity: [1], fn: scalarFn(Math.log, 'ln') },
  log: { sig: 'log(x)', doc: 'Base-10 logarithm.', arity: [1], fn: scalarFn(Math.log10, 'log') },
  floor: { sig: 'floor(x)', doc: 'Round down.', arity: [1], fn: scalarFn(Math.floor, 'floor') },
  ceil: { sig: 'ceil(x)', doc: 'Round up.', arity: [1], fn: scalarFn(Math.ceil, 'ceil') },
  round: { sig: 'round(x)', doc: 'Round to nearest.', arity: [1], fn: scalarFn(Math.round, 'round') },
  sign: { sig: 'sign(x)', doc: '−1, 0 or 1.', arity: [1], fn: scalarFn(Math.sign, 'sign') },
  min: { sig: 'min(a, b, …)', doc: 'Smallest number.', fn: (a) => scalar(Math.min(...a.map((v, i) => num(v, 'min', i)))) },
  max: { sig: 'max(a, b, …)', doc: 'Largest number.', fn: (a) => scalar(Math.max(...a.map((v, i) => num(v, 'max', i)))) },
}

function asPlane(v: Value, fn: string): M.Plane {
  if (v.kind !== 'plane') throw new EvalError(`${fn}: expected a plane, got ${typeName(v)}`)
  return v
}

function makePlane(a: Value[], fn: string): Value {
  const n = comps(a[0], fn, 0)
  dims23(n, fn)
  if (fn === 'line' && n.length !== 2) throw new EvalError('line: normal must be 2D (use plane() in 3D)')
  if (M.length(n) === 0) throw new EvalError(`${fn}: normal must not be a zero vector`)
  // plane(N, P): the plane through P, so offset = −N·P.
  if (a[1].kind === 'point') {
    sameDims(n, a[1].c, fn)
    return { kind: 'plane', n, d: -M.dot(n, a[1].c) }
  }
  return { kind: 'plane', n, d: num(a[1], fn, 1) }
}

export function callBuiltin(name: string, args: Value[], ctx: Ctx): Value {
  const b = BUILTINS[name]
  if (!b) throw new EvalError(`unknown function '${name}'`)
  if (b.arity && !b.arity.includes(args.length)) {
    const want = b.arity.join(' or ')
    throw new EvalError(`${name}() takes ${want} argument${b.arity.at(-1) === 1 ? '' : 's'}, got ${args.length} — ${b.sig}`)
  }
  if (!b.arity && args.length === 0) throw new EvalError(`${name}() needs arguments — ${b.sig}`)
  try {
    return b.fn(args, ctx)
  } catch (e) {
    // Re-wrap math-module errors so the UI treats them uniformly.
    if (e instanceof M.MathError) throw new EvalError(e.message)
    throw e
  }
}
