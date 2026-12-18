// Pure matrix math. A matrix is an array of rows: m[row][col].

import { MathError, type Vec } from './vec'

export type Mat = number[][]

export const rows = (m: Mat): number => m.length
export const cols = (m: Mat): number => (m.length ? m[0].length : 0)
export const sizeStr = (m: Mat): string => `${rows(m)}×${cols(m)}`

/** Validates that every row has the same length; returns the matrix. */
export function checkRect(m: Mat): Mat {
  if (m.length === 0 || m[0].length === 0) throw new MathError('matrix: empty matrix')
  const c = m[0].length
  for (const r of m) {
    if (r.length !== c) throw new MathError('matrix: rows have different lengths')
  }
  return m
}

export const identity = (n: number): Mat => {
  if (!Number.isInteger(n) || n < 1 || n > 16) throw new MathError('identity: size must be an integer 1…16')
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)))
}

export const transpose = (m: Mat): Mat => Array.from({ length: cols(m) }, (_, j) => m.map((r) => r[j]))

export const column = (m: Mat, j: number): Vec => m.map((r) => r[j])

/** (AB)ᵢⱼ = Σₖ AᵢₖBₖⱼ. Requires cols(A) = rows(B). */
export function matMul(a: Mat, b: Mat): Mat {
  if (cols(a) !== rows(b)) {
    throw new MathError(`matrix multiply: ${sizeStr(a)} × ${sizeStr(b)} — inner sizes differ (${cols(a)} ≠ ${rows(b)})`)
  }
  const out: Mat = []
  for (let i = 0; i < rows(a); i++) {
    const row: number[] = []
    for (let j = 0; j < cols(b); j++) {
      let s = 0
      for (let k = 0; k < cols(a); k++) s += a[i][k] * b[k][j]
      row.push(s)
    }
    out.push(row)
  }
  return out
}

/** M·v: each output component is a row of M dotted with v. */
export function matVec(m: Mat, v: Vec): Vec {
  if (cols(m) !== v.length) {
    throw new MathError(`matrix × vector: ${sizeStr(m)} × ${v.length}D — sizes differ (${cols(m)} ≠ ${v.length})`)
  }
  return m.map((r) => r.reduce((s, x, k) => s + x * v[k], 0))
}

export function matAdd(a: Mat, b: Mat, sign = 1): Mat {
  if (rows(a) !== rows(b) || cols(a) !== cols(b)) {
    throw new MathError(`matrix ${sign > 0 ? 'add' : 'subtract'}: sizes differ (${sizeStr(a)} vs ${sizeStr(b)})`)
  }
  return a.map((r, i) => r.map((x, j) => x + sign * b[i][j]))
}

export const matScale = (m: Mat, k: number): Mat => m.map((r) => r.map((x) => x * k))

export function matMulElem(a: Mat, b: Mat): Mat {
  if (rows(a) !== rows(b) || cols(a) !== cols(b)) {
    throw new MathError(`mul: sizes differ (${sizeStr(a)} vs ${sizeStr(b)})`)
  }
  return a.map((r, i) => r.map((x, j) => x * b[i][j]))
}

/**
 * Inverse by Gauss–Jordan elimination with partial pivoting:
 * row-reduce [M | I] to [I | M⁻¹].
 */
export function inverse(m: Mat): Mat {
  const n = rows(m)
  if (n !== cols(m)) throw new MathError(`inverse: matrix must be square (got ${sizeStr(m)})`)
  const a = m.map((r, i) => [...r, ...identity(n)[i]])
  for (let c = 0; c < n; c++) {
    // Pick the row with the largest pivot for numerical stability.
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    if (Math.abs(a[p][c]) < 1e-12) throw new MathError('inverse: matrix is singular (determinant ≈ 0)')
    ;[a[c], a[p]] = [a[p], a[c]]
    const piv = a[c][c]
    for (let j = 0; j < 2 * n; j++) a[c][j] /= piv
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = a[r][c]
      if (f !== 0) for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j]
    }
  }
  return a.map((r) => r.slice(n))
}

/** Determinant via LU-style elimination; product of pivots (sign flips on swaps). */
export function det(m: Mat): number {
  const n = rows(m)
  if (n !== cols(m)) throw new MathError(`det: matrix must be square (got ${sizeStr(m)})`)
  const a = m.map((r) => [...r])
  let d = 1
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    if (a[p][c] === 0) return 0
    if (p !== c) {
      ;[a[c], a[p]] = [a[p], a[c]]
      d = -d
    }
    d *= a[c][c]
    for (let r = c + 1; r < n; r++) {
      const f = a[r][c] / a[c][c]
      for (let j = c; j < n; j++) a[r][j] -= f * a[c][j]
    }
  }
  return d
}

/**
 * Embed an n×n linear map into an (n+1)×(n+1) affine one:
 * [[M, 0], [0, 1]] — so 3×3 rotations compose with 4×4 translations.
 */
export function embedAffine(m: Mat): Mat {
  const n = rows(m)
  return Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i < n && j < n ? m[i][j] : i === j ? 1 : 0)),
  )
}

export function approxEqual(a: Mat, b: Mat, eps = 1e-9): boolean {
  if (rows(a) !== rows(b) || cols(a) !== cols(b)) return false
  return a.every((r, i) => r.every((x, j) => Math.abs(x - b[i][j]) <= eps))
}
