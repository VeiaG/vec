// Adaptive XY grid: spacing follows the zoom level (1-2-5 steps like Desmos).

import * as THREE from 'three'

/** Round a raw spacing up to 1, 2 or 5 × 10ⁿ. */
export function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

export interface GridParams {
  cx: number
  cy: number
  extent: number
  major: number
  minor: number
  /** Fade lines out toward the edge (3D), or keep them uniform (2D). */
  fade: boolean
}

export const gridKey = (g: GridParams) => `${g.cx}|${g.cy}|${g.extent}|${g.major}|${g.fade}`

/**
 * Build grid lines on z = 0 as vertex-colored segments. Each line is split into
 * pieces so the alpha can fall off radially when `fade` is on.
 */
export function buildGrid(g: GridParams, minorColor: THREE.Color, majorColor: THREE.Color): THREE.LineSegments {
  const pos: number[] = []
  const col: number[] = []
  const pieces = g.fade ? 16 : 1
  const x0 = g.cx - g.extent
  const x1 = g.cx + g.extent
  const y0 = g.cy - g.extent
  const y1 = g.cy + g.extent
  const alphaAt = (x: number, y: number) => {
    if (!g.fade) return 1
    const r = Math.hypot(x - g.cx, y - g.cy) / g.extent
    return THREE.MathUtils.clamp((1 - r) / 0.45, 0, 1)
  }
  const push = (ax: number, ay: number, bx: number, by: number, c: THREE.Color, k: number) => {
    for (let i = 0; i < pieces; i++) {
      const t0 = i / pieces
      const t1 = (i + 1) / pieces
      const px = ax + (bx - ax) * t0
      const py = ay + (by - ay) * t0
      const qx = ax + (bx - ax) * t1
      const qy = ay + (by - ay) * t1
      pos.push(px, py, 0, qx, qy, 0)
      col.push(c.r, c.g, c.b, alphaAt(px, py) * k, c.r, c.g, c.b, alphaAt(qx, qy) * k)
    }
  }
  const n = Math.round((2 * g.extent) / g.minor)
  const ratio = Math.round(g.major / g.minor)
  const startX = Math.round(x0 / g.minor)
  const startY = Math.round(y0 / g.minor)
  for (let i = 0; i <= n; i++) {
    const kx = startX + i
    const ky = startY + i
    const isMajX = kx % ratio === 0
    const isMajY = ky % ratio === 0
    // x = 0 and y = 0 are drawn by the axes.
    if (kx !== 0) push(kx * g.minor, y0, kx * g.minor, y1, isMajX ? majorColor : minorColor, 1)
    if (ky !== 0) push(x0, ky * g.minor, x1, ky * g.minor, isMajY ? majorColor : minorColor, 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
  const lines = new THREE.LineSegments(geo, mat)
  lines.renderOrder = -1
  lines.frustumCulled = false
  return lines
}
