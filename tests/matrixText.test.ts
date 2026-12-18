import { describe, expect, it } from 'vitest'
import { identityCells, matrixCells, matrixLiteral, serializeMatrix } from '@/lang/matrixText'

describe('matrix text', () => {
  it('splits a named literal into cells', () => {
    expect(matrixCells('M = [[1, 0], [0, 1]]')).toEqual({ prefix: 'M = ', cells: [['1', '0'], ['0', '1']] })
  })
  it('keeps expressions with nested parentheses and brackets in one cell', () => {
    const t = matrixCells('R = [[cos(a), -sin(a)], [det([[1, 2], [3, 4]]), max(1, 2)]]')
    expect(t?.cells).toEqual([
      ['cos(a)', '-sin(a)'],
      ['det([[1, 2], [3, 4]])', 'max(1, 2)'],
    ])
  })
  it('accepts bare literals and odd spacing', () => {
    expect(matrixCells('  [[1,2,3]]')).toEqual({ prefix: '', cells: [['1', '2', '3']] })
  })
  it('rejects anything that is not exactly a literal', () => {
    for (const t of ['M = identity(2)', 'M = [[1, 0], [0, 1]] * 2', 'f(x) = [[x]]', 'M = [[1, 0], [0]]', 'v = (1, 2)', 'M = [[1, 0]'])
      expect(matrixCells(t)).toBeNull()
  })
  it('round-trips through serialize', () => {
    const src = 'M = [[1, cos(a)], [0, 2k]]'
    expect(serializeMatrix(matrixCells(src)!)).toBe(src)
  })
  it('fills empty cells with 0 on request', () => {
    expect(serializeMatrix({ prefix: 'A = ', cells: [['', '1']] }, true)).toBe('A = [[0, 1]]')
  })
  it('writes numbers as literals', () => {
    expect(matrixLiteral([[Math.cos(Math.PI / 6), -0], [1e-9, 2]])).toBe('[[0.866025, 0], [0, 2]]')
    expect(identityCells(2, 3)).toEqual([['1', '0', '0'], ['0', '1', '0']])
  })
})
