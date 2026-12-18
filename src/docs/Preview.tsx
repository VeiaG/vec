// A lightweight 2D-canvas thumbnail of an example's objects. The docs page has
// dozens of examples, and browsers cap WebGL contexts, so this draws with the
// plain canvas API: 2D scenes as-is, 3D scenes through a fixed orthographic
// camera that can be dragged around.

import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { planeBasis } from '@/math'
import type { LabelPlace, Value } from '@/lang/values'
import { readable } from '@/lib/contrast'
import { cn } from '@/lib/utils'

export interface PreviewItem {
  name?: string
  color: string
  value: Value
  /** For matrices: draw where the basis vectors go. */
  basis: boolean
}

// Same as the app's AXIS_COLORS (src/view/common.ts — not imported to keep three.js out of this page).
const AXIS = ['#e5484d', '#30a46c', '#3e63dd']
// The app's default 3D camera: azimuth −58°, 28° above the XY plane (Z is up).
const DEFAULT_CAM = { az: (-58 * Math.PI) / 180, el: (28 * Math.PI) / 180 }

type V3 = [number, number, number]

const v3 = (c: number[]): V3 => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mulS = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: V3) => Math.sqrt(dot(a, a))

/** Primitives in world coordinates, built once per value change. */
type Prim =
  | { t: 'arrow'; a: V3; b: V3; color: string; thin?: boolean }
  | { t: 'dot'; p: V3; color: string }
  | { t: 'seg'; a: V3; b: V3; color: string; faint?: boolean }
  | { t: 'poly'; pts: V3[]; color: string }
  | { t: 'line2'; p: V3; d: V3; color: string }
  | { t: 'label'; p: V3; text: string; color: string; place?: LabelPlace }

/** Which way is up in 3D, as in the app (store's Coords; not imported to keep this file light). */
export type PreviewCoords = 'z-up' | 'y-up' | 'y-up-left'

/** Data → scene (Z up) coordinates: Y up turns a quarter about X; left-handed also mirrors Z. */
const toScene = (coords: PreviewCoords) => (p: V3): V3 =>
  coords === 'y-up' ? [p[0], -p[2], p[1]] : coords === 'y-up-left' ? [p[0], p[2], p[1]] : p

function mapPrim(p: Prim, f: (v: V3) => V3): Prim {
  switch (p.t) {
    case 'arrow':
    case 'seg':
      return { ...p, a: f(p.a), b: f(p.b) }
    case 'dot':
    case 'label':
      return { ...p, p: f(p.p) }
    case 'line2':
      return { ...p, p: f(p.p), d: f(p.d) }
    case 'poly':
      return { ...p, pts: p.pts.map(f) }
  }
}

/** Is this a 3D scene? Mirrors the app's Auto mode (any 3D object → 3D). */
function sceneDim(items: PreviewItem[]): 2 | 3 {
  for (const { value: v } of items) {
    if (v.kind === 'vector' || v.kind === 'point') {
      if (v.c.length === 3) return 3
    } else if (v.kind === 'arrow' && v.v.length === 3) return 3
    else if (v.kind === 'segment' && v.a.length === 3) return 3
    else if (v.kind === 'plane' && v.n.length === 3) return 3
    else if (v.kind === 'matrix' && v.m.length >= 3) return 3
    else if (v.kind === 'label' && v.at.length === 3) return 3
  }
  return 2
}

/** Turn values into primitives. Planes are sized after everything else is known. */
function buildPrims(items: PreviewItem[]): Prim[] {
  const prims: Prim[] = []
  const planes: { n: V3; d: number; color: string; name?: string }[] = []
  for (const { value: v, color, name, basis } of items) {
    switch (v.kind) {
      case 'vector': {
        const b = v3(v.c)
        prims.push({ t: 'arrow', a: [0, 0, 0], b, color })
        if (name) prims.push({ t: 'label', p: b, text: name, color })
        break
      }
      case 'point': {
        const p = v3(v.c)
        prims.push({ t: 'dot', p, color })
        if (name) prims.push({ t: 'label', p, text: name, color })
        break
      }
      case 'arrow': {
        const a = v3(v.from)
        const b = add(a, v3(v.v))
        prims.push({ t: 'arrow', a, b, color })
        if (name) prims.push({ t: 'label', p: b, text: name, color })
        break
      }
      case 'segment': {
        const a = v3(v.a)
        const b = v3(v.b)
        prims.push({ t: 'seg', a, b, color }, { t: 'dot', p: a, color }, { t: 'dot', p: b, color })
        if (name) prims.push({ t: 'label', p: mulS(add(a, b), 0.5), text: name, color })
        break
      }
      case 'label':
        prims.push({ t: 'label', p: v3(v.at), text: v.s, color, place: v.place })
        break
      case 'plane':
        if (v.n.length === 2) {
          // n·X + d = 0 → closest point to the origin, running perpendicular to n.
          const n = v3(v.n)
          const p = mulS(n, -v.d / dot(n, n))
          prims.push({ t: 'line2', p, d: [-n[1], n[0], 0], color })
          if (name) prims.push({ t: 'label', p, text: name, color })
        } else planes.push({ n: v3(v.n), d: v.d, color, name })
        break
      case 'matrix': {
        if (!basis) break
        const m = v.m
        const rows = m.length
        if (rows !== m[0].length || rows < 2 || rows > 4) break
        const dim = rows === 2 ? 2 : 3
        // Column j of M is where the j-th basis vector goes; a 4×4 also moves the origin.
        const col = (j: number): V3 => v3(Array.from({ length: dim }, (_, i) => m[i][j]))
        const o: V3 = rows === 4 ? col(3) : [0, 0, 0]
        const cols = Array.from({ length: dim }, (_, j) => col(j))
        // Outline of the transformed unit square / cube.
        for (let mask = 0; mask < 1 << dim; mask++) {
          for (let j = 0; j < dim; j++) {
            if (mask & (1 << j)) continue
            let p = o
            for (let k = 0; k < dim; k++) if (mask & (1 << k)) p = add(p, cols[k])
            prims.push({ t: 'seg', a: p, b: add(p, cols[j]), color, faint: true })
          }
        }
        cols.forEach((c, j) => prims.push({ t: 'arrow', a: o, b: add(o, c), color: AXIS[j] }))
        if (name) prims.push({ t: 'label', p: add(o, add(cols[0], cols[1])), text: name, color })
        break
      }
    }
  }

  // Planes: a square around the point of the plane nearest to the scene's centre.
  if (planes.length) {
    const pts = pointsOf(prims)
    const c = pts.length ? mulS(pts.reduce(add, [0, 0, 0] as V3), 1 / pts.length) : ([0, 0, 0] as V3)
    const r = Math.max(1.5, ...pts.map((p) => len(sub(p, c))))
    for (const pl of planes) {
      const nn = dot(pl.n, pl.n)
      const center = sub(c, mulS(pl.n, (dot(pl.n, c) + pl.d) / nn))
      const [e1, e2] = planeBasis(pl.n).map(v3)
      const s = r * 0.8
      const corner = (a: number, b: number) => add(center, add(mulS(e1, a * s), mulS(e2, b * s)))
      prims.push({ t: 'poly', pts: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], color: pl.color })
      prims.push({ t: 'arrow', a: center, b: add(center, mulS(pl.n, 1 / Math.sqrt(nn))), color: pl.color, thin: true })
      if (pl.name) prims.push({ t: 'label', p: corner(1, 1), text: pl.name, color: pl.color })
    }
  }
  return prims
}

/** All finite points of the primitives (for fitting the view). */
function pointsOf(prims: Prim[]): V3[] {
  const out: V3[] = []
  for (const p of prims) {
    if (p.t === 'arrow' || p.t === 'seg') out.push(p.a, p.b)
    else if (p.t === 'dot' || p.t === 'line2' || p.t === 'label') out.push(p.p)
    else if (p.t === 'poly') out.push(...p.pts)
  }
  return out
}

/** Pick 1, 2 or 5 × 10ᵏ so that `span` holds about `count` steps. */
function niceStep(span: number, count: number): number {
  const raw = span / count
  const k = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map((m) => m * k).find((s) => s >= raw) ?? 10 * k
}

function draw(canvas: HTMLCanvasElement, data: Prim[], dim: 2 | 3, cam: { az: number; el: number }, coords: PreviewCoords) {
  const f = toScene(coords)
  const prims = dim === 3 && coords !== 'z-up' ? data.map((p) => mapPrim(p, f)) : data
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return
  const dpr = window.devicePixelRatio || 1
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  const g = canvas.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)

  const css = getComputedStyle(document.documentElement)
  const bg = css.getPropertyValue('--background').trim() || '#fff'
  const gridColor = css.getPropertyValue('--border').trim() || '#ddd'

  // Camera basis: screen x = p·right, screen y = p·up (orthographic).
  let right: V3 = [1, 0, 0]
  let up: V3 = [0, 1, 0]
  if (dim === 3) {
    const { az, el } = cam
    right = [-Math.sin(az), Math.cos(az), 0]
    up = [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)]
  }
  const pts = pointsOf(prims)
  pts.push([0, 0, 0])

  // Fit: 2D uses the bounding box; 3D a bounding sphere, so orbiting never rescales.
  let cx: number, cy: number, scale: number
  let center: V3 = [0, 0, 0]
  if (dim === 2) {
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const pad = Math.max(0.6, 0.12 * Math.max(x1 - x0, y1 - y0))
    ;[x0, x1, y0, y1] = [x0 - pad, x1 + pad, y0 - pad, y1 + pad]
    scale = Math.min(w / (x1 - x0), h / (y1 - y0))
    cx = (x0 + x1) / 2
    cy = (y0 + y1) / 2
  } else {
    const lo = [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i])))
    const hi = [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])))
    center = v3(lo.map((l, i) => (l + hi[i]) / 2))
    const r = Math.max(1, ...pts.map((p) => len(sub(p, center))))
    scale = Math.min(w, h) / (1.9 * r)
    cx = 0
    cy = 0
  }
  const S = (p: V3): [number, number] => {
    const q = sub(p, center)
    return [w / 2 + (dot(q, right) - cx) * scale, h / 2 - (dot(q, up) - cy) * scale]
  }

  g.clearRect(0, 0, w, h)
  g.lineCap = 'round'
  g.lineJoin = 'round'

  // ── grid and axes ──
  const line = (a: V3, b: V3, color: string, width: number, alpha = 1) => {
    const [ax, ay] = S(a)
    const [bx, by] = S(b)
    g.globalAlpha = alpha
    g.strokeStyle = color
    g.lineWidth = width
    g.beginPath()
    g.moveTo(ax, ay)
    g.lineTo(bx, by)
    g.stroke()
    g.globalAlpha = 1
  }
  if (dim === 2) {
    const step = niceStep(Math.max(w, h) / scale, 10)
    const span = Math.max(w, h) / scale
    const xa = Math.floor((cx - span) / step) * step
    const ya = Math.floor((cy - span) / step) * step
    for (let x = xa; x <= cx + span; x += step) line([x, cy - span, 0], [x, cy + span, 0], gridColor, 1)
    for (let y = ya; y <= cy + span; y += step) line([cx - span, y, 0], [cx + span, y, 0], gridColor, 1)
    line([cx - span, 0, 0], [cx + span, 0, 0], AXIS[0], 1.5, 0.8)
    line([0, cy - span, 0], [0, cy + span, 0], AXIS[1], 1.5, 0.8)
  } else {
    const ext = Math.max(2, ...pts.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1]))))
    const step = niceStep(ext, 5)
    const G = Math.ceil(ext / step + 1) * step
    for (let k = -G; k <= G + 1e-9; k += step) {
      line([k, -G, 0], [k, G, 0], gridColor, 1)
      line([-G, k, 0], [G, k, 0], gridColor, 1)
    }
    const zTop = Math.max(2, ...pts.map((p) => p[2])) + step * 0.5
    g.font = 'italic 600 12px "Geist Mono Variable", monospace'
    // The data axes, wherever the coordinate system puts them: the vertical one only upward.
    ;['x', 'y', 'z'].forEach((name, i) => {
      const e: V3 = [0, 0, 0]
      e[i] = 1
      const d = f(e)
      const vertical = Math.abs(d[2]) > 0.5
      const end: V3 = vertical ? [0, 0, zTop] : mulS(d, G)
      line([0, 0, 0], end, AXIS[i], 1.5, 0.8)
      if (!vertical) line([0, 0, 0], mulS(d, -G), AXIS[i], 1, 0.3)
      const [x, y] = S(end)
      g.fillStyle = AXIS[i]
      g.fillText(name, x + 4, y - 4)
    })
  }

  // ── objects: filled shapes first, then lines, then dots and labels on top ──
  const order: Prim['t'][] = ['poly', 'line2', 'seg', 'arrow', 'dot', 'label']
  for (const kind of order) {
    for (const p of prims) {
      if (p.t !== kind) continue
      switch (p.t) {
        case 'poly': {
          g.beginPath()
          p.pts.map(S).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
          g.closePath()
          g.fillStyle = p.color
          g.globalAlpha = 0.16
          g.fill()
          g.globalAlpha = 0.6
          g.strokeStyle = p.color
          g.lineWidth = 1
          g.stroke()
          g.globalAlpha = 1
          break
        }
        case 'line2': {
          const far = (2 * Math.max(w, h)) / scale / Math.max(1e-9, len(p.d))
          line(add(p.p, mulS(p.d, -far)), add(p.p, mulS(p.d, far)), p.color, 2)
          break
        }
        case 'seg':
          line(p.a, p.b, p.color, p.faint ? 1 : 2.5, p.faint ? 0.5 : 1)
          break
        case 'arrow': {
          const [ax, ay] = S(p.a)
          const [bx, by] = S(p.b)
          const dx = bx - ax
          const dy = by - ay
          const L = Math.hypot(dx, dy)
          if (L < 1) break
          const head = Math.min(p.thin ? 7 : 10, L * 0.45)
          const ux = dx / L
          const uy = dy / L
          g.strokeStyle = p.color
          g.fillStyle = p.color
          g.lineWidth = p.thin ? 1.5 : 2.5
          g.beginPath()
          g.moveTo(ax, ay)
          g.lineTo(bx - ux * head * 0.8, by - uy * head * 0.8)
          g.stroke()
          g.beginPath()
          g.moveTo(bx, by)
          g.lineTo(bx - ux * head - uy * head * 0.45, by - uy * head + ux * head * 0.45)
          g.lineTo(bx - ux * head + uy * head * 0.45, by - uy * head - ux * head * 0.45)
          g.closePath()
          g.fill()
          break
        }
        case 'dot': {
          const [x, y] = S(p.p)
          g.beginPath()
          g.arc(x, y, 4, 0, Math.PI * 2)
          g.fillStyle = p.color
          g.fill()
          g.strokeStyle = bg
          g.lineWidth = 1.5
          g.stroke()
          break
        }
        case 'label': {
          const [x, y] = S(p.p)
          // Names sit up-right of their object; label(P, "…", place) text goes where the app puts it.
          const rows = p.text.split('\n')
          const h = rows.length * 15
          let tx = x + 6
          let top = y - 6 - 12 // name: baseline 6px above, ~12px tall
          let align: CanvasTextAlign = 'left'
          if (p.place) {
            g.font = '500 12px "Geist Variable", sans-serif'
            if (p.place === 'right') [tx, top] = [x + 10, y - 3]
            else if (p.place === 'left') [tx, top, align] = [x - 10, y - 3, 'right']
            else if (p.place === 'above') [tx, top, align] = [x, y - 10 - h, 'center']
            else if (p.place === 'below') [tx, top, align] = [x, y + 10, 'center']
            else [tx, top, align] = [x, y - h / 2, 'center']
          } else g.font = '600 12px "Geist Mono Variable", monospace'
          g.textAlign = align
          g.textBaseline = 'top'
          g.lineWidth = 3
          g.strokeStyle = bg
          g.fillStyle = readable(p.color, document.documentElement.classList.contains('dark'))
          rows.forEach((row, k) => {
            g.strokeText(row, tx, top + k * 15)
            g.fillText(row, tx, top + k * 15)
          })
          g.textAlign = 'left'
          g.textBaseline = 'alphabetic'
          break
        }
      }
    }
  }
}

/** Canvas thumbnail; in 3D, drag to orbit and double-click to reset (unless `still`). */
export function Preview({
  items,
  still = false,
  coords = 'z-up',
  className,
}: {
  items: PreviewItem[]
  still?: boolean
  coords?: PreviewCoords
  className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { resolvedTheme } = useTheme()
  const [cam, setCam] = useState(DEFAULT_CAM)
  const [size, setSize] = useState(0)
  const dim = sceneDim(items)

  // Redraw when the canvas is resized.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize(el.clientWidth * 1e4 + el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Next frame, so a theme switch has already updated the CSS variables.
    const id = requestAnimationFrame(() => draw(el, buildPrims(items), dim, cam, coords))
    return () => cancelAnimationFrame(id)
  }, [items, dim, cam, size, resolvedTheme, coords])

  const drag = useRef<{ x: number; y: number } | null>(null)
  // Absolutely positioned, so the canvas fills its column without its own size feeding back into the layout.
  return (
    <div className={cn('relative h-full min-h-[220px]', className)}>
      <canvas
        ref={ref}
        className={cn('absolute inset-0 block size-full', dim === 3 && !still && 'cursor-grab touch-none active:cursor-grabbing')}
        title={dim === 3 && !still ? 'Drag to orbit · double-click to reset' : undefined}
        onPointerDown={(e) => {
          if (dim !== 3 || still) return
          drag.current = { x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x
          const dy = e.clientY - d.y
          drag.current = { x: e.clientX, y: e.clientY }
          setCam((c) => ({ az: c.az - dx * 0.01, el: Math.max(-1.5, Math.min(1.5, c.el + dy * 0.01)) }))
        }}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => setCam(DEFAULT_CAM)}
      />
    </div>
  )
}
