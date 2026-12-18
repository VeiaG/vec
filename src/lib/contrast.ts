const cache = new Map<string, string>()

const rgb = (hex: string): number[] => {
  const h = hex.replace('#', '')
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255)
}
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const hex = (c: number[]) => '#' + c.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')

/**
 * An object's color, made legible as text on the viewport background: a color too close to the
 * background (white text on the light theme, black on the dark one) is mixed toward the opposite
 * end until it reaches 3:1 contrast. Colors that already read well come back unchanged.
 */
export function readable(color: string, dark: boolean): string {
  const key = `${color}|${dark}`
  const hit = cache.get(key)
  if (hit) return hit
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return color
  const bgL = dark ? lum([0.04, 0.04, 0.04]) : 1
  const contrast = (c: number[]) => {
    const [a, b] = [lum(c) + 0.05, bgL + 0.05]
    return Math.max(a, b) / Math.min(a, b)
  }
  const base = rgb(color)
  const end = dark ? 1 : 0
  let c = base
  for (let t = 0.1; contrast(c) < 3 && t <= 1.0001; t += 0.1) c = base.map((x) => x + (end - x) * t)
  const out = c === base ? color : hex(c)
  cache.set(key, out)
  return out
}
