// The landing page's background: a faint coordinate grid with the basis vectors i and j,
// deformed by a 2×2 matrix that changes as you scroll. Plain canvas, redrawn only while it moves.

import { useEffect, useRef } from 'react'

const UNIT = 88 // px per grid unit
const DEG = Math.PI / 180

/**
 * The matrix at scroll progress p (0 = top, 1 = bottom), as [a, b, c, d] for [[a, b], [c, d]].
 * One continuous motion: the grid keeps turning, while a shear and a stretch swell toward the
 * middle of the page and settle again. M = stretch · shear · rotation.
 */
function matrixAt(p: number): [number, number, number, number] {
  const th = 50 * DEG * p
  const swell = Math.sin(Math.PI * p) // 0 → 1 → 0
  const sh = 0.45 * swell
  const sx = 1 + 0.25 * swell
  const sy = 1 / sx // keeps the area
  const [c, s] = [Math.cos(th), Math.sin(th)]
  const r = [c, -s, s, c]
  const h = [r[0] + sh * r[2], r[1] + sh * r[3], r[2], r[3]]
  return [sx * h[0], sx * h[1], sy * h[2], sy * h[3]]
}

export function ScrollGrid() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let shown = 0 // eased progress actually drawn
    let raf = 0

    const progress = () => {
      const max = document.documentElement.scrollHeight - innerHeight
      return still || max <= 0 ? 0 : Math.min(1, Math.max(0, scrollY / max))
    }

    const draw = (p: number) => {
      const w = innerWidth
      const h = innerHeight
      const dpr = Math.min(devicePixelRatio, 2)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      const g = canvas.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)

      const [a, b, c, d] = matrixAt(p)
      const ox = w * 0.5
      const oy = h * 0.5
      // Math y points up; the screen's y points down.
      const S = (x: number, y: number): [number, number] => [ox + (a * x + b * y) * UNIT, oy - (c * x + d * y) * UNIT]

      const css = getComputedStyle(document.documentElement)
      const dark = document.documentElement.classList.contains('dark')
      const line = (x0: number, y0: number, x1: number, y1: number, color: string, width: number) => {
        const [p0x, p0y] = S(x0, y0)
        const [p1x, p1y] = S(x1, y1)
        g.strokeStyle = color
        g.lineWidth = width
        g.beginPath()
        g.moveTo(p0x, p0y)
        g.lineTo(p1x, p1y)
        g.stroke()
      }

      // Enough lines to cover the screen however the matrix squeezes it.
      const n = Math.min(60, Math.ceil(Math.hypot(w, h) / UNIT / 0.5))
      const ink = css.getPropertyValue('--muted-foreground').trim() || '#888'
      g.globalAlpha = dark ? 0.16 : 0.14
      for (let k = -n; k <= n; k++) {
        if (k === 0) continue
        line(k, -n, k, n, ink, 1)
        line(-n, k, n, k, ink, 1)
      }
      g.globalAlpha = dark ? 0.4 : 0.35
      line(0, -n, 0, n, ink, 1.25)
      line(-n, 0, n, 0, ink, 1.25)

      // Basis vectors: where M sends i and j.
      g.globalAlpha = dark ? 0.85 : 0.7
      arrow(g, S(0, 0), S(1, 0), '#e5484d')
      arrow(g, S(0, 0), S(0, 1), '#30a46c')
      g.globalAlpha = 1
    }

    const tick = () => {
      raf = 0
      const target = progress()
      shown += (target - shown) * 0.18
      if (Math.abs(target - shown) < 0.0005) shown = target
      draw(shown)
      if (shown !== target) raf = requestAnimationFrame(tick)
    }
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }

    shown = progress()
    draw(shown)
    addEventListener('scroll', kick, { passive: true })
    addEventListener('resize', kick)
    // Theme switches change the colors.
    const mo = new MutationObserver(kick)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('scroll', kick)
      removeEventListener('resize', kick)
      mo.disconnect()
    }
  }, [])

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 size-full" />
}

function arrow(g: CanvasRenderingContext2D, [x0, y0]: [number, number], [x1, y1]: [number, number], color: string) {
  const ang = Math.atan2(y1 - y0, x1 - x0)
  const head = 9
  g.strokeStyle = g.fillStyle = color
  g.lineWidth = 2.5
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(x0, y0)
  g.lineTo(x1 - head * 0.6 * Math.cos(ang), y1 - head * 0.6 * Math.sin(ang))
  g.stroke()
  g.beginPath()
  g.moveTo(x1, y1)
  g.lineTo(x1 - head * Math.cos(ang - 0.45), y1 - head * Math.sin(ang - 0.45))
  g.lineTo(x1 - head * Math.cos(ang + 0.45), y1 - head * Math.sin(ang + 0.45))
  g.closePath()
  g.fill()
}
