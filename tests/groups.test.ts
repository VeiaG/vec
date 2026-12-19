import { describe, expect, it } from 'vitest'
import { drawnIds, moveBy, normalize, reorder, visibleRows } from '@/state/groups'
import { deserialize, serialize } from '@/state/persist'
import type { Line } from '@/state/store'

const L = (id: string, extra: Partial<Line> = {}): Line => ({ id, text: id, color: '#000000', visible: true, ...extra })
const G = (id: string, extra: Partial<Line> = {}): Line => L(id, { kind: 'group', ...extra })
const ids = (lines: Line[]) => lines.map((l) => (l.group ? `${l.group}/${l.id}` : l.id)).join(' ')

describe('groups', () => {
  it('normalize keeps members right after their header', () => {
    const lines = [L('a', { group: 'g' }), L('b'), G('g'), L('c', { group: 'g' }), L('d', { group: 'gone' })]
    expect(ids(normalize(lines))).toBe('b g g/a g/c d')
  })

  it('collapsed groups hide their lines in the sidebar only', () => {
    const lines = [G('g', { collapsed: true }), L('a', { group: 'g' }), L('b')]
    expect(visibleRows(lines).map((l) => l.id)).toEqual(['g', 'b'])
    expect([...drawnIds(lines)]).toEqual(['a', 'b'])
  })

  it('a hidden group hides everything in it', () => {
    const lines = [G('g', { visible: false }), L('a', { group: 'g' }), L('b')]
    expect([...drawnIds(lines)]).toEqual(['b'])
  })

  it('dragging a line under a header puts it in the group', () => {
    const lines = [L('a'), G('g'), L('x', { group: 'g' })]
    expect(ids(reorder(lines, 'a', 'g'))).toBe('g g/a g/x')
  })

  it('dragging a line out of a group to the top level takes it out', () => {
    const lines = [L('a'), G('g'), L('x', { group: 'g' }), L('y', { group: 'g' })]
    expect(ids(reorder(lines, 'y', 'a'))).toBe('y a g g/x')
  })

  it('dropping just below a group keeps a member in, keeps an outsider out', () => {
    const lines = [G('g'), L('x', { group: 'g' }), L('y', { group: 'g' }), L('b'), L('c')]
    // x dragged below the last member (from inside the group) stays in it.
    expect(ids(reorder(lines, 'x', 'y'))).toBe('g g/y g/x b c')
    // c dragged onto b's spot lands right below the group's last member: stays top-level.
    expect(ids(reorder(lines, 'c', 'b'))).toBe('g g/x g/y c b')
  })

  it('dragging a header moves the whole group', () => {
    const lines = [L('a'), G('g'), L('x', { group: 'g' }), L('b')]
    expect(ids(reorder(lines, 'g', 'a'))).toBe('g g/x a b')
    expect(ids(reorder(lines, 'g', 'b'))).toBe('a b g g/x')
  })

  it('move up/down swaps within a group or whole blocks at the top level', () => {
    const lines = [L('a'), G('g'), L('x', { group: 'g' }), L('y', { group: 'g' })]
    expect(ids(moveBy(lines, 'y', -1))).toBe('a g g/y g/x')
    expect(moveBy(lines, 'x', -1)).toBe(lines) // already first in its group
    expect(ids(moveBy(lines, 'g', -1))).toBe('g g/x g/y a')
  })

  it('survives a save/load round trip', () => {
    const lines = [L('a'), G('g', { collapsed: true, visible: false }), L('x', { group: 'g' })]
    const back = deserialize(serialize({ lines, angle: 'deg', view: 'auto', projection: 'persp', coords: 'z-up' }))!.lines
    expect(back.map((l) => [l.text, l.kind ?? '', !!l.collapsed, l.visible])).toEqual([
      ['a', '', false, true],
      ['g', 'group', true, false],
      ['x', '', false, true],
    ])
    expect(back[2].group).toBe(back[1].id)
  })

  it('keeps a group description, and drops an empty one', () => {
    const doc = (lines: Line[]) => ({ lines, angle: 'deg' as const, view: 'auto' as const, projection: 'persp' as const, coords: 'z-up' as const })
    const s = serialize(doc([G('g', { description: 'Where the camera looks' }), G('h', { description: '  ' })]))
    expect(s.l.map((l) => l.d)).toEqual(['Where the camera looks', undefined])
    expect(deserialize(s)!.lines.map((l) => l.description)).toEqual(['Where the camera looks', undefined])
  })

  it('keeps the coordinate system', () => {
    for (const coords of ['z-up', 'y-up', 'y-up-left'] as const) {
      const d = deserialize(serialize({ lines: [], angle: 'deg', view: 'auto', projection: 'persp', coords }))!
      expect(d.coords).toBe(coords)
    }
    expect(serialize({ lines: [], angle: 'deg', view: 'auto', projection: 'persp', coords: 'z-up' }).cs).toBeUndefined()
  })
})
