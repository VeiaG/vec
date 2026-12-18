import { describe, expect, it } from 'vitest'
import { readable } from '@/lib/contrast'

describe('readable text colors', () => {
  it('keeps colors that already contrast', () => {
    expect(readable('#e5484d', true)).toBe('#e5484d')
    expect(readable('#0090ff', false)).toBe('#0090ff')
  })
  it('darkens white on light, lightens black on dark', () => {
    expect(readable('#ffffff', false)).not.toBe('#ffffff')
    expect(readable('#111111', true)).not.toBe('#111111')
    expect(parseInt(readable('#ffffff', false).slice(1, 3), 16)).toBeLessThan(150)
    expect(parseInt(readable('#111111', true).slice(1, 3), 16)).toBeGreaterThan(100)
  })
})
