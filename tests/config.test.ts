import { describe, expect, it } from 'vitest'
import { publicUrl } from '../server/config.ts'

describe('publicUrl', () => {
  it('drops the container port Coolify puts in https URLs', () => {
    expect(publicUrl('https://vec.veiag.dev:3000/', 3000)).toBe('https://vec.veiag.dev')
    expect(publicUrl('https://vec.veiag.dev:3000', 3000)).toBe('https://vec.veiag.dev')
  })
  it('keeps real ports and plain URLs', () => {
    expect(publicUrl('http://localhost:5199', 3000)).toBe('http://localhost:5199')
    expect(publicUrl('http://localhost:3000', 3000)).toBe('http://localhost:3000')
    expect(publicUrl('https://example.com:8443/', 3000)).toBe('https://example.com:8443')
    expect(publicUrl('https://vec.veiag.dev/', 3000)).toBe('https://vec.veiag.dev')
  })
})
