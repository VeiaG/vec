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
    expect(val(['a = 3', 'b = -2a'])).toEqual({ kind: 'scalar', v: -6 })
    expect(val(['a = 3', 'b = (1, -2a)'])).toEqual({ kind: 'vector', c: [1, -6] })
    expect(val(['a = 3', 'b = 1 - 2a ^ 2'])).toEqual({ kind: 'scalar', v: -17 })
  })

  it('suggests * when two values stand side by side', () => {
    expect(() => parseLine('c = a b')).toThrow(/write \*, as in a \* b/)
    expect(() => parseLine('c = (a, b c)')).toThrow(/as in b \* c/)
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

describe('user functions', () => {
  const err = (src: string[], i = src.length - 1) => run(src)[i].error ?? ''

  it('defines and calls a function', () => {
    close(val(['proj(a, b) = dot(a, b) / dot(b, b) * b', 'proj((2, 3), (1, 0))']), [2, 0])
  })
  it('works in any order and captures globals', () => {
    close(val(['y = f(2)', 'f(x) = k * x + 1', 'k = 3'], 0), [7])
  })
  it('functions call functions', () => {
    close(val(['sq(x) = x^2', 'hyp(a, b) = sqrt(sq(a) + sq(b))', 'hyp(3, 4)']), [5])
  })
  it('parameters shadow globals', () => {
    close(val(['x = 100', 'f(x) = x + 1', 'f(1)']), [2])
  })
  it('zero-parameter functions', () => {
    close(val(['two() = 2', 'two() * 3']), [6])
  })
  it('a function line has no value and is not a slider', () => {
    const [r] = run(['f(x) = 2'])
    expect(r.value).toBeUndefined()
    expect(r.isSlider).toBe(false)
    expect(r.fn).toEqual({ params: ['x'] })
    expect(r.name).toBe('f')
  })
  it('reports arity errors with the signature', () => {
    expect(err(['f(a, b) = a + b', 'f(1)'])).toMatch(/f\(\) takes 2 arguments, got 1 — f\(a, b\)/)
  })
  it('reports errors inside the body with the function name', () => {
    expect(err(['f(v) = normalize(v)', 'f((0, 0))'])).toMatch(/^in f\(\): normalize/)
  })
  it('unknown functions are not offered as sliders', () => {
    const r = run(['g(2)'])[0]
    expect(r.error).toMatch(/unknown function 'g'/)
    expect(r.missing).toBeUndefined()
  })
  it('unknown globals in a body are offered as sliders', () => {
    expect(run(['f(x) = x * k'])[0].missing).toEqual(['k'])
  })
  it('detects recursion and cycles', () => {
    expect(err(['f(x) = f(x)'])).toMatch(/refers to itself/)
    expect(err(['f(x) = g(x)', 'g(x) = f(x)'], 0)).toMatch(/circular/)
  })
  it('using a function as a value or a value as a function is an error', () => {
    expect(err(['f(x) = x', 'f + 1'])).toMatch(/'f' is a function — call it like f\(x\)/)
    expect(err(['k = 2', 'k(1)'])).toMatch(/'k' is not a function/)
  })
  it('rejects duplicate and built-in parameter names', () => {
    expect(err(['f(a, a) = a'])).toMatch(/appears twice/)
    expect(err(['f(dot) = 1'])).toMatch(/clashes with the built-in/)
  })
  it('a call followed by = is not a definition', () => {
    expect(err(['f(1) = 2'])).toMatch(/syntax error/)
  })
  it('a function line that fails to parse still owns its name', () => {
    expect(err(['f(x) = x +', 'f(1)'])).toMatch(/depends on 'f', which has an error/)
  })
})

describe('text and labels', () => {
  const text = (src: string[], i = src.length - 1) => {
    const v = val(src, i)
    if (v.kind !== 'text' && v.kind !== 'label') throw new Error(`not text: ${v.kind}`)
    return v.s
  }
  const err = (src: string[]) => run(src).at(-1)!.error ?? ''

  it('quoted text, with escapes', () => {
    expect(text(['"hello"'])).toBe('hello')
    expect(text(['"say \\"hi\\"\\nbye"'])).toBe('say "hi"\nbye')
  })
  it('+ joins text with anything, numbers rounded like everywhere', () => {
    expect(text(['v = (3, 4)', '"|v| = " + length(v)'])).toBe('|v| = 5')
    expect(text(['"P is " + point(1, 2.34567)'])).toBe('P is (1, 2.346)')
    expect(text(['1 + "x"'])).toBe('1x')
  })
  it('templates embed expressions', () => {
    expect(text(['a = 30', '`sin ${a}° = ${sin(a)}`'])).toBe('sin 30° = 0.5')
    expect(text(['`${"nested"} ${`x${1 + 1}`}`'])).toBe('nested x2')
    expect(text(['`plain`'])).toBe('plain')
  })
  it('template expressions are dependencies', () => {
    const r = run(['t = `k = ${k}`'])[0]
    expect(r.missing).toEqual(['k'])
  })
  it('label places text at a point', () => {
    const v = val(['v = (1, 2)', 'label(point(1, 2), `v = ${v}`)'])
    expect(v).toEqual({ kind: 'label', at: [1, 2], s: 'v = (1, 2)', place: 'right' })
    expect(val(['label((0, 0, 1), "top", "above")'])).toMatchObject({ place: 'above' })
  })
  it('text works inside user functions', () => {
    expect(text(['tag(P, s) = label(P, s + "!")', 'tag((0, 0, 1), "top")'])).toBe('top!')
  })
  it('errors', () => {
    expect(err(['"a" - 1'])).toMatch(/doesn't work on text/)
    expect(err(['"open'])).toMatch(/closing "/)
    expect(err(['`x ${1 +`'])).toMatch(/missing its '}'|syntax error/)
    expect(err(['`x ${}`'])).toMatch(/empty/)
    expect(err(['label((1, 2, 3, 4), "x")'])).toMatch(/2D or 3D|label/)
    expect(err(['label((1, 2), "x", "up")'])).toMatch(/place must be one of/)
  })
})
