// Pure vector math on plain number arrays (any dimension).
// All functions are side-effect free and return new arrays.

export type Vec = number[]

export class MathError extends Error {}

function sameDim(a: Vec, b: Vec, op: string): void {
  if (a.length !== b.length) {
    throw new MathError(`${op}: dimension mismatch (${a.length}D vs ${b.length}D)`)
  }
}

export const add = (a: Vec, b: Vec): Vec => {
  sameDim(a, b, 'add')
  return a.map((x, i) => x + b[i])
}

export const sub = (a: Vec, b: Vec): Vec => {
  sameDim(a, b, 'subtract')
  return a.map((x, i) => x - b[i])
}

export const scale = (a: Vec, k: number): Vec => a.map((x) => x * k)

export const neg = (a: Vec): Vec => a.map((x) => -x)

/** Element-wise (Hadamard) product. */
export const mul = (a: Vec, b: Vec): Vec => {
  sameDim(a, b, 'mul')
  return a.map((x, i) => x * b[i])
}

/** a·b = Σ aᵢbᵢ — |a||b|cos θ. */
export const dot = (a: Vec, b: Vec): number => {
  sameDim(a, b, 'dot')
  return a.reduce((s, x, i) => s + x * b[i], 0)
}

/**
 * a × b for 3D vectors: perpendicular to both, length |a||b|sin θ,
 * direction by the right-hand rule.
 */
export const cross = (a: Vec, b: Vec): Vec => {
  if (a.length !== 3 || b.length !== 3) {
    throw new MathError(`cross: needs two 3D vectors (got ${a.length}D and ${b.length}D)`)
  }
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** 2D "cross product": the z component of (a,0)×(b,0), i.e. signed parallelogram area. */
export const cross2 = (a: Vec, b: Vec): number => a[0] * b[1] - a[1] * b[0]

export const length = (a: Vec): number => Math.sqrt(dot(a, a))

export const normalize = (a: Vec): Vec => {
  const l = length(a)
  if (l === 0) throw new MathError('normalize: zero-length vector')
  return scale(a, 1 / l)
}

/** Projection of v onto u: (v·u / u·u) u — the component of v along u. */
export const project = (v: Vec, onto: Vec): Vec => {
  const uu = dot(onto, onto)
  if (uu === 0) throw new MathError('project: cannot project onto a zero vector')
  return scale(onto, dot(v, onto) / uu)
}

/** Mirror v across the line/plane with normal n: v − 2 (v·n / n·n) n. */
export const reflect = (v: Vec, n: Vec): Vec => {
  const nn = dot(n, n)
  if (nn === 0) throw new MathError('reflect: normal is a zero vector')
  return sub(v, scale(n, (2 * dot(v, n)) / nn))
}

/** Unsigned angle between two vectors in radians, from cos θ = a·b / (|a||b|). */
export const angleBetween = (a: Vec, b: Vec): number => {
  const d = length(a) * length(b)
  if (d === 0) throw new MathError('angle: zero-length vector')
  return Math.acos(Math.min(1, Math.max(-1, dot(a, b) / d)))
}
