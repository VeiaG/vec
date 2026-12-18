// Shared helpers for the three.js view: fat lines, screen-space math, frame context.

import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import type { LabelLayer } from './labels'

export const AXIS_COLORS = { x: '#e5484d', y: '#30a46c', z: '#3e63dd' }

/** Everything an object needs to lay itself out for the current frame. */
export interface FrameCtx {
  /**
   * The camera as seen from data coordinates (the coordinate system is applied to it), so
   * screen math on data points just works. Render with the real camera, not this one.
   */
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera
  /** Data coordinates → the scene's (Z-up) coordinates; set on the objects' root. */
  world: THREE.Matrix4
  w: number
  h: number
  labels: LabelLayer
  /** 0 = full 3D perspective, 1 = flat 2D (top-down orthographic). */
  flat: number
  raycaster: THREE.Raycaster
  /** Dark theme? (Text colors get nudged for contrast against the background.) */
  dark: boolean
}

export { readable } from '@/lib/contrast'

/** World units covered by one screen pixel at position p (depends on depth in perspective). */
export function worldPerPixel(ctx: FrameCtx, p: THREE.Vector3): number {
  const cam = ctx.camera
  if (cam instanceof THREE.OrthographicCamera) return (cam.top - cam.bottom) / cam.zoom / ctx.h
  const depth = Math.max(1e-6, -p.clone().applyMatrix4(cam.matrixWorldInverse).z)
  return (2 * depth * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / ctx.h
}

/** Project a world point to pixel coordinates; null if behind the camera. */
export function toScreen(ctx: FrameCtx, p: THREE.Vector3): THREE.Vector2 | null {
  const v = p.clone().applyMatrix4(ctx.camera.matrixWorldInverse)
  if (ctx.camera instanceof THREE.PerspectiveCamera && v.z > -ctx.camera.near) return null
  v.applyMatrix4(ctx.camera.projectionMatrix)
  return new THREE.Vector2(((v.x + 1) / 2) * ctx.w, ((1 - v.y) / 2) * ctx.h)
}

/** Pixel distance from (mx, my) to a world-space segment, clipped against the near plane. */
export function screenSegDist(ctx: FrameCtx, a: THREE.Vector3, b: THREE.Vector3, mx: number, my: number): number {
  const cam = ctx.camera
  let va = a.clone().applyMatrix4(cam.matrixWorldInverse)
  let vb = b.clone().applyMatrix4(cam.matrixWorldInverse)
  if (cam instanceof THREE.PerspectiveCamera) {
    const zn = -cam.near * 1.01
    if (va.z > zn && vb.z > zn) return Infinity
    // Clip the part behind the camera: move the endpoint onto the near plane.
    if (va.z > zn) va = va.lerp(vb, (va.z - zn) / (va.z - vb.z))
    else if (vb.z > zn) vb = vb.lerp(va, (vb.z - zn) / (vb.z - va.z))
  }
  const proj = (v: THREE.Vector3) => {
    const p = v.clone().applyMatrix4(cam.projectionMatrix)
    return new THREE.Vector2(((p.x + 1) / 2) * ctx.w, ((1 - p.y) / 2) * ctx.h)
  }
  const pa = proj(va)
  const pb = proj(vb)
  const ab = pb.clone().sub(pa)
  const m = new THREE.Vector2(mx, my)
  const t = ab.lengthSq() < 1e-9 ? 0 : THREE.MathUtils.clamp(m.clone().sub(pa).dot(ab) / ab.lengthSq(), 0, 1)
  return pa.add(ab.multiplyScalar(t)).distanceTo(m)
}

// ── fat lines (pixel width, independent of zoom) ──

const lineMats = new Set<LineMaterial>()

export function lineMaterial(color: THREE.ColorRepresentation, width: number, opacity = 1): LineMaterial {
  const m = new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth: width,
    worldUnits: false,
    transparent: opacity < 1,
    opacity,
    // Screen-space quads: a mirrored (left-handed) world matrix flips their winding.
    side: THREE.DoubleSide,
  })
  lineMats.add(m)
  return m
}

export function disposeLineMaterial(m: LineMaterial) {
  lineMats.delete(m)
  m.dispose()
}

/** LineMaterial needs the viewport size to convert pixel widths. */
export function setLineResolution(w: number, h: number) {
  for (const m of lineMats) m.resolution.set(w, h)
}

export function fatLine(points: THREE.Vector3[], mat: LineMaterial): Line2 {
  const g = new LineGeometry()
  g.setPositions(points.flatMap((p) => [p.x, p.y, p.z]))
  const l = new Line2(g, mat)
  l.frustumCulled = false
  return l
}

/** Move the endpoints of a 2-point fat line in place (no GPU buffer reallocation). */
export function setSegment(line: Line2, a: THREE.Vector3, b: THREE.Vector3) {
  const attr = line.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
  const arr = attr.data.array as Float32Array
  arr[0] = a.x
  arr[1] = a.y
  arr[2] = a.z
  arr[3] = b.x
  arr[4] = b.y
  arr[5] = b.z
  attr.data.needsUpdate = true
}

export const v3 = (c: number[]) => new THREE.Vector3(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0)

export function disposeTree(o: THREE.Object3D) {
  o.traverse((x) => {
    const mesh = x as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
    if (!mat) return
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      if (m instanceof LineMaterial) disposeLineMaterial(m)
      else m.dispose()
    }
  })
}
