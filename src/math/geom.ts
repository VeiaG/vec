// Planes (3D) / lines (2D) and segments.
// A plane is the set of points P with  n·P + d = 0.

import { add, dot, length, MathError, scale, sub, type Vec } from './vec'

export interface Plane {
  n: Vec
  d: number
}

/**
 * Signed distance from P to the plane: (n·P + d) / |n|.
 * Positive on the side the normal points to.
 */
export function signedDistance(pl: Plane, p: Vec): number {
  const len = length(pl.n)
  if (len === 0) throw new MathError('signedDistance: plane normal is a zero vector')
  return (dot(pl.n, p) + pl.d) / len
}

/** The point of the plane closest to the origin: −d n / |n|². */
export function planeOrigin(pl: Plane): Vec {
  const nn = dot(pl.n, pl.n)
  if (nn === 0) throw new MathError('plane: normal is a zero vector')
  return scale(pl.n, -pl.d / nn)
}

/**
 * Segment A→B against a plane. With f(P) = n·P + d, the segment point
 * A + t(B − A) hits the plane where f = 0, i.e. t = f(A) / (f(A) − f(B)).
 * Returns null when the segment does not reach the plane (t ∉ [0,1]) or is parallel.
 */
export function intersectSegmentPlane(a: Vec, b: Vec, pl: Plane): Vec | null {
  const fa = dot(pl.n, a) + pl.d
  const fb = dot(pl.n, b) + pl.d
  const denom = fa - fb
  if (Math.abs(denom) < 1e-12) return Math.abs(fa) < 1e-12 ? [...a] : null
  const t = fa / denom
  if (t < -1e-12 || t > 1 + 1e-12) return null
  return add(a, scale(sub(b, a), t))
}

/**
 * Two unit vectors spanning the plane (perpendicular to n), used to draw a quad.
 * Picks the world axis least aligned with n to avoid a degenerate cross product.
 */
export function planeBasis(n: Vec): [Vec, Vec] {
  const len = length(n)
  if (len === 0) throw new MathError('plane: normal is a zero vector')
  const u = scale(n, 1 / len)
  const ax = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  // e1 = ax − (ax·u)u, normalized; e2 = u × e1.
  const e1raw = sub(ax, scale(u, dot(ax, u)))
  const e1 = scale(e1raw, 1 / length(e1raw))
  const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]]
  return [e1, e2]
}
