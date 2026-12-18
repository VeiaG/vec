// Arithmetic operators between values, with the type rules of the language.

import * as M from '@/math'
import { toText } from './format'
import { EvalError, matrix, point, scalar, typeName, vector, type Value } from './values'

type Op = '+' | '-' | '*' | '/' | '^'

const isVecLike = (v: Value): v is Extract<Value, { kind: 'vector' | 'point' }> =>
  v.kind === 'vector' || v.kind === 'point'

function sameDim(a: number[], b: number[], op: string) {
  if (a.length !== b.length) throw new EvalError(`dimension mismatch: ${a.length}D ${op} ${b.length}D`)
}

/**
 * Matrix × (vector | point | dir).
 * If M has one more column than the vector has components, the vector is made
 * homogeneous: w = 1 for points and vectors (translation applies), w = 0 for
 * dir(v) (translation ignored). If the result is homogeneous too, w is dropped
 * (dividing by w for projective points).
 */
export function applyMatrix(m: number[][], c: number[], isDir: boolean): number[] {
  const cols = m[0].length
  const n = c.length
  if (cols === n) return M.matVec(m, c)
  if (cols === n + 1) {
    const r = M.matVec(m, [...c, isDir ? 0 : 1])
    if (r.length !== n + 1) return r
    const w = r[n]
    const head = r.slice(0, n)
    if (isDir || Math.abs(w) < 1e-12 || Math.abs(w - 1) < 1e-12) return head
    return head.map((x) => x / w)
  }
  throw new EvalError(`matrix × vector: ${M.sizeStr(m)} matrix cannot multiply a ${n}D vector (needs ${cols} or ${cols - 1} components)`)
}

/** M1 × M2, letting an n×n linear map compose with an (n+1)×(n+1) affine one. */
function matMulPromote(a: number[][], b: number[][]): number[][] {
  const ra = a.length, ca = a[0].length, rb = b.length, cb = b[0].length
  if (ca !== rb && ra === ca && rb === cb) {
    if (ra === rb + 1) return M.matMul(a, M.embedAffine(b))
    if (rb === ra + 1) return M.matMul(M.embedAffine(a), b)
  }
  return M.matMul(a, b)
}

function mulMatrixBy(m: number[][], b: Value): Value {
  switch (b.kind) {
    case 'scalar':
      return matrix(M.matScale(m, b.v))
    case 'matrix':
      return matrix(matMulPromote(m, b.m))
    case 'vector':
      return vector(applyMatrix(m, b.c, !!b.dir), !!b.dir)
    case 'point':
      return point(applyMatrix(m, b.c, false))
    case 'arrow': {
      // Transform the base as a point and the direction as a direction.
      const from = applyMatrix(m, b.from, false)
      return { kind: 'arrow', from, v: applyMatrix(m, b.v, true) }
    }
    case 'segment':
      return { kind: 'segment', a: applyMatrix(m, b.a, false), b: applyMatrix(m, b.b, false) }
    default:
      throw new EvalError(`cannot multiply a matrix by ${typeName(b)}`)
  }
}

function matrixPower(m: number[][], k: number): number[][] {
  if (m.length !== m[0].length) throw new EvalError('matrix power: matrix must be square')
  if (!Number.isInteger(k)) throw new EvalError('matrix power: exponent must be an integer')
  let base = k < 0 ? M.inverse(m) : m
  let e = Math.abs(k)
  let out = M.identity(m.length)
  // Exponentiation by squaring.
  while (e > 0) {
    if (e & 1) out = M.matMul(out, base)
    base = M.matMul(base, base)
    e >>= 1
  }
  return out
}

export function binary(op: Op, a: Value, b: Value): Value {
  // Text: `+` joins, anything else is a mistake.
  if (a.kind === 'text' || b.kind === 'text') {
    if (op === '+') return { kind: 'text', s: toText(a) + toText(b) }
    throw new EvalError(`'${op}' doesn't work on text — use + to join, or \`… \${x} …\``)
  }
  // number ∘ number
  if (a.kind === 'scalar' && b.kind === 'scalar') {
    switch (op) {
      case '+': return scalar(a.v + b.v)
      case '-': return scalar(a.v - b.v)
      case '*': return scalar(a.v * b.v)
      case '/':
        if (b.v === 0) throw new EvalError('division by zero')
        return scalar(a.v / b.v)
      case '^': return scalar(Math.pow(a.v, b.v))
    }
  }

  if (op === '+' || op === '-') {
    const word = op === '+' ? 'add' : 'subtract'
    if (isVecLike(a) && isVecLike(b)) {
      if (a.c.length !== b.c.length) {
        throw new EvalError(`dimension mismatch: cannot ${word} ${typeName(a)} and ${typeName(b)}`)
      }
      const c = op === '+' ? M.add(a.c, b.c) : M.sub(a.c, b.c)
      // point − point = vector; point ± vector = point; vector + vector = vector.
      if (a.kind === 'point' && b.kind === 'point') return op === '-' ? vector(c) : point(c)
      if (a.kind === 'point' || b.kind === 'point') return point(c)
      return vector(c, !!a.dir && !!b.dir)
    }
    if (a.kind === 'matrix' && b.kind === 'matrix') return matrix(M.matAdd(a.m, b.m, op === '+' ? 1 : -1))
    if (a.kind === 'arrow' && b.kind === 'vector') {
      sameDim(a.v, b.c, op)
      return { kind: 'arrow', from: a.from, v: op === '+' ? M.add(a.v, b.c) : M.sub(a.v, b.c) }
    }
    throw new EvalError(`cannot ${word} ${typeName(a)} and ${typeName(b)}`)
  }

  if (op === '*') {
    if (a.kind === 'matrix') return mulMatrixBy(a.m, b)
    if (a.kind === 'scalar') {
      if (b.kind === 'vector') return vector(M.scale(b.c, a.v), b.dir)
      if (b.kind === 'point') return point(M.scale(b.c, a.v))
      if (b.kind === 'arrow') return { kind: 'arrow', from: b.from, v: M.scale(b.v, a.v) }
      if (b.kind === 'matrix') return matrix(M.matScale(b.m, a.v))
    }
    // v * k is the same as k * v.
    if (b.kind === 'scalar') return binary('*', b, a)
    if (isVecLike(a) && isVecLike(b)) {
      throw new EvalError('vector × vector is ambiguous — use dot(a, b), cross(a, b) or mul(a, b)')
    }
    if (isVecLike(a) && b.kind === 'matrix') {
      throw new EvalError('vector × matrix is not supported — write M * v (matrix on the left)')
    }
    throw new EvalError(`cannot multiply ${typeName(a)} by ${typeName(b)}`)
  }

  if (op === '/') {
    if (b.kind !== 'scalar') throw new EvalError(`cannot divide by ${typeName(b)}`)
    if (b.v === 0) throw new EvalError('division by zero')
    return binary('*', scalar(1 / b.v), a)
  }

  // op === '^'
  if (a.kind === 'matrix' && b.kind === 'scalar') return matrix(matrixPower(a.m, b.v))
  throw new EvalError(`cannot raise ${typeName(a)} to a power`)
}

export function unaryMinus(a: Value): Value {
  switch (a.kind) {
    case 'scalar':
      return scalar(-a.v)
    case 'vector':
      return vector(M.neg(a.c), a.dir)
    case 'point':
      return point(M.neg(a.c))
    case 'matrix':
      return matrix(M.matScale(a.m, -1))
    case 'arrow':
      return { kind: 'arrow', from: a.from, v: M.neg(a.v) }
    case 'plane':
      return { kind: 'plane', n: M.neg(a.n), d: -a.d }
    default:
      throw new EvalError(`cannot negate ${typeName(a)}`)
  }
}
