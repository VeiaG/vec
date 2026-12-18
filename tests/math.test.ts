import { describe, expect, it } from 'vitest'
import {
  approxEqual,
  column,
  cross,
  det,
  dot,
  identity,
  intersectSegmentPlane,
  inverse,
  length,
  matMul,
  matVec,
  MathError,
  normalize,
  project,
  reflect,
  rot2,
  rotX,
  rotY,
  rotZ,
  signedDistance,
  translateMat,
  transpose,
  type Mat,
} from '@/math'

const EPS = 1e-9
const rand = (seed: number) => () => {
  // Small deterministic LCG so the "random" tests are reproducible.
  seed = (seed * 1664525 + 1013904223) % 2 ** 32
  return seed / 2 ** 32 * 10 - 5
}

describe('vectors', () => {
  it('cross product is orthogonal to both inputs', () => {
    const r = rand(1)
    for (let i = 0; i < 50; i++) {
      const a = [r(), r(), r()]
      const b = [r(), r(), r()]
      const c = cross(a, b)
      expect(dot(c, a)).toBeCloseTo(0, 9)
      expect(dot(c, b)).toBeCloseTo(0, 9)
    }
  })

  it('cross follows the right-hand rule', () => {
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1])
  })

  it('normalize gives unit length', () => {
    expect(length(normalize([3, 4]))).toBeCloseTo(1)
    expect(() => normalize([0, 0])).toThrow(MathError)
  })

  it('project and reflect', () => {
    expect(project([2, 3], [1, 0])).toEqual([2, 0])
    expect(reflect([1, -1], [0, 1])).toEqual([1, 1])
  })

  it('dot throws on dimension mismatch', () => {
    expect(() => dot([1, 2], [1, 2, 3])).toThrow(/dimension mismatch/)
  })
})

describe('matrices', () => {
  const rotations: [string, (t: number) => Mat][] = [
    ['rotX', rotX],
    ['rotY', rotY],
    ['rotZ', rotZ],
    ['rot2', rot2],
  ]

  for (const [name, R] of rotations) {
    it(`${name}: columns are unit length and mutually orthogonal`, () => {
      for (const t of [0.3, 1.2, -2.5, Math.PI]) {
        const m = R(t)
        const n = m.length
        for (let i = 0; i < n; i++) {
          expect(length(column(m, i))).toBeCloseTo(1, 12)
          for (let j = i + 1; j < n; j++) expect(dot(column(m, i), column(m, j))).toBeCloseTo(0, 12)
        }
        expect(det(m)).toBeCloseTo(1, 12)
      }
    })

    it(`${name}: transpose(R) == inverse(R)`, () => {
      const m = R(0.77)
      expect(approxEqual(transpose(m), inverse(m), EPS)).toBe(true)
    })
  }

  it('inverse(M) * M ≈ identity', () => {
    const r = rand(7)
    for (const n of [2, 3, 4]) {
      for (let k = 0; k < 10; k++) {
        const m = Array.from({ length: n }, () => Array.from({ length: n }, r))
        if (Math.abs(det(m)) < 1e-3) continue
        expect(approxEqual(matMul(inverse(m), m), identity(n), 1e-8)).toBe(true)
        expect(approxEqual(matMul(m, inverse(m)), identity(n), 1e-8)).toBe(true)
      }
    }
  })

  it('inverse throws on singular and non-square matrices', () => {
    expect(() => inverse([[1, 2], [2, 4]])).toThrow(/singular/)
    expect(() => inverse([[1, 2, 3], [4, 5, 6]])).toThrow(/square/)
  })

  it('matrix multiplication throws on incompatible sizes', () => {
    expect(() => matMul(identity(3), identity(4))).toThrow(MathError)
    expect(() => matMul([[1, 2, 3]], [[1, 2, 3]])).toThrow(/inner sizes differ/)
    expect(() => matVec(identity(3), [1, 2])).toThrow(MathError)
  })

  it('non-square multiplication works when sizes agree', () => {
    const a = [[1, 2, 3], [4, 5, 6]] // 2×3
    const b = [[1], [0], [1]] // 3×1
    expect(matMul(a, b)).toEqual([[4], [10]])
  })

  it('rotZ(90°) maps x̂ to ŷ', () => {
    const v = matVec(rotZ(Math.PI / 2), [1, 0, 0])
    expect(v[0]).toBeCloseTo(0)
    expect(v[1]).toBeCloseTo(1)
  })

  it('translate moves points (w=1) but not directions (w=0)', () => {
    const T = translateMat([1, 2, 3])
    expect(matVec(T, [1, 1, 1, 1])).toEqual([2, 3, 4, 1])
    expect(matVec(T, [1, 1, 1, 0])).toEqual([1, 1, 1, 0])
  })
})

describe('geometry', () => {
  const pl = { n: [0, 0, 2], d: -4 } // z = 2

  it('signed distance', () => {
    expect(signedDistance(pl, [5, 5, 5])).toBeCloseTo(3)
    expect(signedDistance(pl, [0, 0, 0])).toBeCloseTo(-2)
  })

  it('segment / plane intersection', () => {
    expect(intersectSegmentPlane([0, 0, 0], [0, 0, 4], pl)).toEqual([0, 0, 2])
    expect(intersectSegmentPlane([0, 0, 0], [0, 0, 1], pl)).toBeNull()
    expect(intersectSegmentPlane([0, 0, 0], [1, 0, 0], pl)).toBeNull()
  })
})
