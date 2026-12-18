// Standard transform matrices. Angles here are always in radians;
// the expression layer converts from degrees when needed.

import type { Mat } from './mat'

/** 2D rotation by θ counter-clockwise. */
export const rot2 = (t: number): Mat => [
  [Math.cos(t), -Math.sin(t)],
  [Math.sin(t), Math.cos(t)],
]

/** Rotation about X: the Y/Z plane turns, X stays fixed. */
export const rotX = (t: number): Mat => [
  [1, 0, 0],
  [0, Math.cos(t), -Math.sin(t)],
  [0, Math.sin(t), Math.cos(t)],
]

/** Rotation about Y: Z→X is the positive direction (right-handed). */
export const rotY = (t: number): Mat => [
  [Math.cos(t), 0, Math.sin(t)],
  [0, 1, 0],
  [-Math.sin(t), 0, Math.cos(t)],
]

/** Rotation about Z: X→Y is the positive direction. */
export const rotZ = (t: number): Mat => [
  [Math.cos(t), -Math.sin(t), 0],
  [Math.sin(t), Math.cos(t), 0],
  [0, 0, 1],
]

/** Diagonal scale matrix (2D → 2×2, 3D → 3×3). */
export const scaleMat = (s: number[]): Mat => s.map((x, i) => s.map((_, j) => (i === j ? x : 0)))

/**
 * Homogeneous translation: identity of size n+1 with t in the last column,
 * so M·(p, 1) = (p + t, 1).
 */
export const translateMat = (t: number[]): Mat => {
  const n = t.length
  return Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (j === n && i < n ? t[i] : i === j ? 1 : 0)),
  )
}
