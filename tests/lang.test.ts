import { describe, expect, it } from 'vitest'
import { evaluateDocument, type LineInput } from '@/lang/evaluate'
import { parseLine, ParseError, tokenize } from '@/lang/parser'
import { formatValue } from '@/lang/format'
import type { Value } from '@/lang/values'

const deg = { angle: 'deg' as const }

/** Evaluate lines given as plain strings; returns results by line index. */
function run(src: string[], ctx = deg) {
  const lines: LineInput[] = src.map((text, i) => ({ id: String(i), text }))
  const res = evaluateDocument(lines, ctx)
  return src.map((_, i) => res.lines.get(String(i))!)
}
const val = (src: string[], i = src.length - 1) => {
  const r = run(src)[i]
  if (r.error) throw new Error(r.error)
  return r.value!
}
const close = (v: Value, expected: number[]) => {
  const c = v.kind === 'vector' || v.kind === 'point' ? v.c : v.kind === 'scalar' ? [v.v] : []
  expect(c.length).toBe(expected.length)
  c.forEach((x, i) => expect(x).toBeCloseTo(expected[i], 9))
}

describe('parser', () => {
  it('tokenizes numbers, names and operators', () => {
    expect(tokenize('a1 = .5e1*(x)').map((t) => t.text)).toEqual(['a1', '=', '.5e1', '*', '(', 'x', ')', ''])
  })

  it('respects precedence and associativity', () => {
    expect(val(['1 + 2 * 3'])).toEqual({ kind: 'scalar', v: 7 })
    expect(val(['2 ^ 3 ^ 2'])).toEqual({ kind: 'scalar', v: 512 })
    expect(val(['-2 ^ 2'])).toEqual({ kind: 'scalar', v: -4 })
    expect(val(['10 - 4 - 3'])).toEqual({ kind: 'scalar', v: 3 })
    expect(val(['(1 + 2) * 3'])).toEqual({ kind: 'scalar', v: 9 })
  })

  it('supports implicit multiplication after a number', () => {
    expect(val(['a = 3', 'b = 2a'])).toEqual({ kind: 'scalar', v: 6 })
  })

  it('parses tuples and matrices', () => {
    expect(parseLine('v = (1, 2, 3)').expr.type).toBe('tuple')
    expect(parseLine('M = [[1, 2], [3, 4]]').expr.type).toBe('matrix')
    expect(parseLine('(1)').expr.type).toBe('num')
  })

  it('reports syntax errors with a position', () => {
    expect(() => parseLine('v = (1, 2')).toThrow(ParseError)
    expect(() => parseLine('a = 1 2')).toThrow(/unexpected/)
    expect(() => parseLine('a = $')).toThrow(/unexpected character/)
  })
})

describe('evaluation', () => {
  it('resolves names in any order', () => {
    const r = run(['v = (1, a, 3)', 'a = 2'])
    expect(r[0].value).toEqual({ kind: 'vector', c: [1, 2, 3] })
    expect(r[1].isSlider).toBe(true)
  })

  it('reports cycles on every line of the cycle', () => {
    const r = run(['a = b + 1', 'b = c', 'c = a', 'd = a + 1'])
    expect(r[0].error).toMatch(/circular/)
    expect(r[1].error).toMatch(/circular/)
    expect(r[2].error).toMatch(/circular/)
    expect(r[3].error).toMatch(/depends on 'a'/)
  })

  it('reports self reference', () => {
    expect(run(['a = a + 1'])[0].error).toMatch(/itself/)
  })

  it('reports unknown names without breaking other lines', () => {
    const r = run(['v = (1, q)', 'w = (1, 2)'])
    expect(r[0].error).toBe("unknown name 'q'")
    expect(r[0].missing).toEqual(['q'])
    expect(r[1].value).toEqual({ kind: 'vector', c: [1, 2] })
  })

  it('reports duplicate names', () => {
    expect(run(['a = 1', 'a = 2'])[1].error).toMatch(/already defined/)
  })

  it('reports dimension and size mismatches', () => {
    expect(run(['(1, 2) + (1, 2, 3)'])[0].error).toMatch(/dimension mismatch/)
    expect(run(['[[1, 2, 3]] * [[1, 2, 3]]'])[0].error).toMatch(/inner sizes differ/)
    expect(run(['dot((1, 2), (1, 2, 3))'])[0].error).toMatch(/dimension mismatch/)
    expect(run(['[[1, 2], [3]]'])[0].error).toMatch(/row 2/)
  })

  it('reports dependency errors', () => {
    const r = run(['a = (1, 2', 'b = a * 2'])
    expect(r[0].error).toMatch(/syntax error/)
    expect(r[1].error).toMatch(/depends on 'a'/)
  })

  it('vector algebra', () => {
    close(val(['cross((1, 0, 0), (0, 1, 0))']), [0, 0, 1])
    close(val(['dot((1, 2, 3), (4, 5, 6))']), [32])
    close(val(['length((3, 4))']), [5])
    close(val(['normalize((0, 3))']), [0, 1])
    close(val(['mul((1, 2), (3, 4))']), [3, 8])
    close(val(['2 * (1, 2) - (1, 1)']), [1, 3])
    close(val(['(2, 4) / 2']), [1, 2])
    close(val(['project((2, 3), (1, 0))']), [2, 0])
    close(val(['reflect((1, -1), (0, 1))']), [1, 1])
  })

  it('points and vectors follow affine rules', () => {
    expect(val(['P = point(1, 2)', 'P + (1, 1)']).kind).toBe('point')
    expect(val(['P = point(1, 2)', 'Q = point(3, 3)', 'Q - P']).kind).toBe('vector')
    expect(run(['(1, 2) * (3, 4)'])[0].error).toMatch(/ambiguous/)
  })

  it('angles default to degrees and can be radians', () => {
    close(val(['sin(90)']), [1])
    const r = evaluateDocument([{ id: '0', text: 'sin(pi / 2)' }], { angle: 'rad' })
    close(r.lines.get('0')!.value!, [1])
    close(val(['rotZ(90) * (1, 0, 0)']), [0, 1, 0])
  })

  it('matrix × vector with homogeneous coordinates', () => {
    // 4×4 × 3D point: w = 1, so translation applies.
    close(val(['translate(1, 2, 3) * point(1, 1, 1)']), [2, 3, 4])
    // vectors also get w = 1 …
    close(val(['translate(1, 2, 3) * (1, 1, 1)']), [2, 3, 4])
    // … but dir(v) gets w = 0, so translation is ignored.
    close(val(['translate(1, 2, 3) * dir((1, 1, 1))']), [1, 1, 1])
    // 3×4 affine matrix × 3D point.
    close(val(['[[1,0,0,5],[0,1,0,0],[0,0,1,0]] * point(1, 2, 3)']), [6, 2, 3])
    close(val(['translate(1, 1) * point(1, 2)']), [2, 3])
    expect(run(['identity(4) * (1, 2)'])[0].error).toMatch(/cannot multiply a 2D vector/)
  })

  it('composes 3×3 rotations with 4×4 translations', () => {
    close(val(['T = translate(1, 0, 0) * rotZ(90)', 'T * point(1, 0, 0)']), [1, 1, 0])
  })

  it('inverse, transpose, identity, det', () => {
    const v = val(['M = [[2, 1], [1, 1]]', 'inverse(M) * M'])
    expect(v).toEqual({ kind: 'matrix', m: [[1, 0], [0, 1]] })
    expect(val(['transpose([[1, 2, 3]])'])).toEqual({ kind: 'matrix', m: [[1], [2], [3]] })
    close(val(['det([[2, 0], [0, 3]])']), [6])
    expect(run(['inverse([[1, 2], [2, 4]])'])[0].error).toMatch(/singular/)
  })

  it('planes, signed distance and intersection', () => {
    close(val(['pl = plane((0, 0, 1), -2)', 'signedDistance(pl, point(0, 0, 5))']), [3])
    close(val(['pl = plane((0, 0, 1), -2)', 's = segment(point(0, 0, 0), point(0, 0, 4))', 'intersect(s, pl)']), [0, 0, 2])
    const miss = val(['pl = plane((0, 0, 1), -2)', 's = segment(point(0, 0, 0), point(1, 0, 0))', 'intersect(s, pl)'])
    expect(miss.kind).toBe('none')
  })

  it('component access', () => {
    close(val(['v = (4, 5, 6)', 'v.y']), [5])
    expect(run(['v = (1, 2)', 'v.z'])[1].error).toMatch(/does not exist/)
  })

  it('arity errors include the signature', () => {
    expect(run(['dot((1, 2))'])[0].error).toMatch(/takes 2 arguments.*dot\(a, b\)/)
  })

  it('formats values rounded to 3 decimals', () => {
    expect(formatValue({ kind: 'vector', c: [1 / 3, -0.0001, 2] })).toBe('(0.333, 0, 2)')
    expect(formatValue({ kind: 'plane', n: [0, 0, 1], d: -2 })).toBe('1z − 2 = 0')
  })
})

describe('fixes', () => {
  it('number × matrix scales the matrix', () => {
    close(val(['M = 2 * identity(2)', 'M * (1, 3)']), [2, 6])
  })
  it('a point reflected in a plane uses the plane offset', () => {
    close(val(['pl = plane((0, 0, 1), -2)', 'reflect(point(1, 1, 0.5), pl)']), [1, 1, 3.5])
  })
})
