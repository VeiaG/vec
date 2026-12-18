// Builds three.js objects for evaluated values. Each drawn object can lay
// itself out per frame (screen-constant arrow heads / dots / labels) and
// answer hover hit-tests in screen space.

import * as THREE from 'three'
import type { Line2 } from 'three/addons/lines/Line2.js'
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { planeBasis, planeOrigin } from '@/math'
import type { LabelPlace, Value } from '@/lang/values'
import { AXIS_COLORS, fatLine, lineMaterial, screenSegDist, setSegment, toScreen, v3, worldPerPixel, readable, type FrameCtx } from './common'

export interface SceneItem {
  id: string
  name?: string
  color: string
  value: Value
  showBasis: boolean
}

export interface Drawn {
  root: THREE.Object3D
  frame(ctx: FrameCtx): void
  /** Pixel distance from the cursor to this object (Infinity = miss). */
  hit(ctx: FrameCtx, mx: number, my: number): number
  highlight(on: boolean): void
}

const HEAD_PX = 14
const POINT_PX = 5
const LINE_W = 2.5

// Shared unit geometries; scaled per object.
const coneGeo = new THREE.ConeGeometry(1, 1, 20).translate(0, -0.5, 0) // tip at origin, body along −Y
const sphereGeo = new THREE.SphereGeometry(1, 20, 14)
const UP = new THREE.Vector3(0, 1, 0)

/** An arrow from `from` along `vec`: a fat-line shaft plus a cone head of constant pixel size. */
class Arrow {
  readonly group = new THREE.Group()
  private shaft: Line2
  private head: THREE.Mesh
  private mats: LineMaterial[] = []
  private from: THREE.Vector3
  private vec: THREE.Vector3
  constructor(from: THREE.Vector3, vec: THREE.Vector3, color: string, width = LINE_W) {
    this.from = from
    this.vec = vec
    const mat = lineMaterial(color, width)
    this.mats.push(mat)
    this.shaft = fatLine([from, from.clone().add(vec)], mat)
    this.head = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color }))
    this.group.add(this.shaft, this.head)
  }
  get tip() {
    return this.from.clone().add(this.vec)
  }
  frame(ctx: FrameCtx) {
    const len = this.vec.length()
    this.group.visible = len > 1e-9
    if (!this.group.visible) return
    const tip = this.tip
    const dir = this.vec.clone().divideScalar(len)
    // Constant on-screen head size, but never more than ~45% of the arrow.
    const hl = Math.min(HEAD_PX * worldPerPixel(ctx, tip), 0.45 * len)
    setSegment(this.shaft, this.from, tip.clone().addScaledVector(dir, -hl * 0.8))
    this.head.position.copy(tip)
    this.head.quaternion.setFromUnitVectors(UP, dir)
    this.head.scale.set(hl * 0.36, hl, hl * 0.36)
  }
  hit(ctx: FrameCtx, mx: number, my: number) {
    return screenSegDist(ctx, this.from, this.tip, mx, my)
  }
  highlight(on: boolean) {
    for (const m of this.mats) m.linewidth = on ? LINE_W * 1.7 : LINE_W
  }
}

/** Draw a label next to a world position, offset a few pixels up-right. */
function label(ctx: FrameCtx, text: string | undefined, p: THREE.Vector3, color: string, dx = 8, dy = -10) {
  if (!text) return
  const s = toScreen(ctx, p)
  if (!s) return
  ctx.labels.add(text, s.x + dx, s.y + dy, { color: readable(color, ctx.dark), className: 'vp-label vp-name' })
}

function arrowItem(item: SceneItem, from: THREE.Vector3, vec: THREE.Vector3): Drawn {
  const a = new Arrow(from, vec, item.color)
  return {
    root: a.group,
    frame(ctx) {
      a.frame(ctx)
      label(ctx, item.name, a.tip, item.color)
    },
    hit: (ctx, mx, my) => a.hit(ctx, mx, my),
    highlight: (on) => a.highlight(on),
  }
}

function pointItem(item: SceneItem, p: THREE.Vector3): Drawn {
  const mesh = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: item.color }))
  mesh.position.copy(p)
  let scale = 1
  return {
    root: mesh,
    frame(ctx) {
      mesh.scale.setScalar(POINT_PX * scale * worldPerPixel(ctx, p))
      label(ctx, item.name, p, item.color)
    },
    hit(ctx, mx, my) {
      const s = toScreen(ctx, p)
      return s ? Math.max(0, s.distanceTo(new THREE.Vector2(mx, my)) - POINT_PX) : Infinity
    },
    highlight(on) {
      scale = on ? 1.5 : 1
    },
  }
}

/**
 * label(P, "…", place): text beside a point, no dot. "right" (default) starts just right of P
 * and a little below it, clear of a dot at P and of that point's name (which sits up-right).
 * Hit area ≈ the text's box.
 */
function textItem(item: SceneItem, p: THREE.Vector3, text: string, place: LabelPlace): Drawn {
  const root = new THREE.Object3D()
  const lines = text.split('\n')
  // Rough box (13px UI font ≈ 7px per character, 16px per line).
  const halfW = (Math.max(...lines.map((l) => l.length)) * 7) / 2 + 4
  const halfH = (lines.length * 16) / 2
  const GAP = 10
  /** Anchor in screen space: where the text goes and the centre of its box. */
  const anchor = (s: THREE.Vector2) => {
    switch (place) {
      case 'left':
        return { x: s.x - GAP, y: s.y - 3 + halfH, align: 'right' as const, cx: s.x - GAP - halfW }
      case 'above':
        return { x: s.x, y: s.y - GAP - halfH, align: 'center' as const, cx: s.x }
      case 'below':
        return { x: s.x, y: s.y + GAP + halfH, align: 'center' as const, cx: s.x }
      case 'center':
        return { x: s.x, y: s.y, align: 'center' as const, cx: s.x }
      default:
        return { x: s.x + GAP, y: s.y - 3 + halfH, align: 'left' as const, cx: s.x + GAP + halfW }
    }
  }
  let strong = false
  return {
    root,
    frame(ctx) {
      const s = toScreen(ctx, p)
      if (!s) return
      const a = anchor(s)
      ctx.labels.add(text, a.x, a.y, {
        color: readable(item.color, ctx.dark),
        align: a.align,
        multiline: lines.length > 1,
        className: strong ? 'vp-label vp-text vp-text-hl' : 'vp-label vp-text',
      })
    },
    hit(ctx, mx, my) {
      const s = toScreen(ctx, p)
      if (!s) return Infinity
      const a = anchor(s)
      const dx = Math.max(0, Math.abs(mx - a.cx) - halfW)
      const dy = Math.max(0, Math.abs(my - a.y) - halfH)
      return Math.hypot(dx, dy)
    },
    highlight(on) {
      strong = on
    },
  }
}

function segmentItem(item: SceneItem, a: THREE.Vector3, b: THREE.Vector3): Drawn {
  const mat = lineMaterial(item.color, LINE_W)
  const line = fatLine([a, b], mat)
  const mid = a.clone().add(b).multiplyScalar(0.5)
  return {
    root: line,
    frame: (ctx) => label(ctx, item.name, mid, item.color),
    hit: (ctx, mx, my) => screenSegDist(ctx, a, b, mx, my),
    highlight(on) {
      mat.linewidth = on ? LINE_W * 1.7 : LINE_W
    },
  }
}

/** 2D line n·X + d = 0, drawn long enough to look infinite, plus its normal. */
function line2dItem(item: SceneItem, n: number[], d: number): Drawn {
  const o = v3(planeOrigin({ n, d }))
  const dir = new THREE.Vector3(-n[1], n[0], 0).normalize()
  const L = 400
  const a = o.clone().addScaledVector(dir, -L)
  const b = o.clone().addScaledVector(dir, L)
  const mat = lineMaterial(item.color, LINE_W)
  const line = fatLine([a, b], mat)
  const normal = new Arrow(o, v3(n).normalize(), item.color, 1.5)
  const group = new THREE.Group()
  group.add(line, normal.group)
  return {
    root: group,
    frame(ctx) {
      normal.frame(ctx)
      label(ctx, item.name, o.clone().addScaledVector(dir, 1.5), item.color)
    },
    hit: (ctx, mx, my) => screenSegDist(ctx, a, b, mx, my),
    highlight(on) {
      mat.linewidth = on ? LINE_W * 1.7 : LINE_W
    },
  }
}

/** Plane n·X + d = 0: a translucent square around the point nearest the origin, plus its normal. */
function planeItem(item: SceneItem, n: number[], d: number, size: number): Drawn {
  const o = v3(planeOrigin({ n, d }))
  const [e1, e2] = planeBasis(n).map(v3)
  const nn = v3(n).normalize()
  const group = new THREE.Group()

  // Orient a unit XY quad into the plane: columns (e1, e2, n̂), translated to o.
  const basis = new THREE.Matrix4().makeBasis(e1, e2, nn).setPosition(o)
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({
      color: item.color,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  quad.applyMatrix4(basis)
  quad.renderOrder = 2

  // Faint grid on the plane helps read its tilt.
  const pts: THREE.Vector3[] = []
  const div = 8
  for (let i = 0; i <= div; i++) {
    const t = -size / 2 + (size * i) / div
    pts.push(new THREE.Vector3(t, -size / 2, 0), new THREE.Vector3(t, size / 2, 0))
    pts.push(new THREE.Vector3(-size / 2, t, 0), new THREE.Vector3(size / 2, t, 0))
  }
  const wire = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.35, depthWrite: false }),
  )
  wire.applyMatrix4(basis)

  const normal = new Arrow(o, nn.clone().multiplyScalar(Math.min(2, size / 4)), item.color, 2)
  group.add(quad, wire, normal.group)
  const corner = o
    .clone()
    .addScaledVector(e1, size / 2)
    .addScaledVector(e2, size / 2)

  return {
    root: group,
    frame(ctx) {
      normal.frame(ctx)
      label(ctx, item.name, corner, item.color)
    },
    hit(ctx, mx, my) {
      const dn = normal.hit(ctx, mx, my)
      if (dn < 8) return dn
      ctx.raycaster.setFromCamera(new THREE.Vector2((mx / ctx.w) * 2 - 1, -(my / ctx.h) * 2 + 1), ctx.camera)
      ctx.raycaster.ray.applyMatrix4(ctx.world) // the quad's world matrix includes the coordinate system
      return ctx.raycaster.intersectObject(quad).length ? 7.5 : Infinity
    },
    highlight(on) {
      ;(quad.material as THREE.MeshBasicMaterial).opacity = on ? 0.3 : 0.16
      normal.highlight(on)
    },
  }
}

/**
 * Where a matrix sends the basis vectors: column j of M is M·eⱼ.
 * 2×2 → i, j in the plane; 3×3 → i, j, k; 4×4 → i, j, k from the translated origin.
 * The transformed unit square/cube is drawn as a faint outline.
 */
function basisItem(item: SceneItem, m: number[][]): Drawn {
  const n = m.length
  const dim = n === 2 ? 2 : 3
  const col = (j: number) => v3(Array.from({ length: dim }, (_, i) => m[i][j]))
  const origin = n === 4 ? col(3) : new THREE.Vector3()
  const cols = Array.from({ length: dim }, (_, j) => col(j))
  const colors = [AXIS_COLORS.x, AXIS_COLORS.y, AXIS_COLORS.z]
  const arrows = cols.map((c, j) => new Arrow(origin, c, colors[j]))
  const group = new THREE.Group()
  arrows.forEach((a) => group.add(a.group))

  // Transformed unit square (2D) or cube (3D) edges.
  const corners: THREE.Vector3[] = []
  for (let mask = 0; mask < 1 << dim; mask++) {
    const p = origin.clone()
    for (let j = 0; j < dim; j++) if (mask & (1 << j)) p.add(cols[j])
    corners.push(p)
  }
  const edges: THREE.Vector3[] = []
  for (let a = 0; a < corners.length; a++) {
    for (let j = 0; j < dim; j++) {
      const b = a | (1 << j)
      if (b !== a) edges.push(corners[a], corners[b])
    }
  }
  const outline = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(edges),
    new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.7 }),
  )
  group.add(outline)
  if (dim === 2) {
    const fill = new THREE.Mesh(
      new THREE.BufferGeometry().setFromPoints([corners[0], corners[1], corners[3], corners[0], corners[3], corners[2]]),
      new THREE.MeshBasicMaterial({ color: item.color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
    )
    group.add(fill)
  }

  const names = ['i', 'j', 'k']
  return {
    root: group,
    frame(ctx) {
      arrows.forEach((a, j) => {
        a.frame(ctx)
        label(ctx, `${item.name ?? 'M'}·${names[j]}`, a.tip, colors[j])
      })
    },
    hit: (ctx, mx, my) => Math.min(...arrows.map((a) => a.hit(ctx, mx, my))),
    highlight: (on) => arrows.forEach((a) => a.highlight(on)),
  }
}

/** Build the drawable for one item, or null if the value has no picture. */
export function buildItem(item: SceneItem, planeSize: number): Drawn | null {
  const v = item.value
  switch (v.kind) {
    case 'vector':
      if (v.c.length < 2 || v.c.length > 3) return null
      return arrowItem(item, new THREE.Vector3(), v3(v.c))
    case 'arrow':
      return arrowItem(item, v3(v.from), v3(v.v))
    case 'point':
      return v.c.length === 2 || v.c.length === 3 ? pointItem(item, v3(v.c)) : null
    case 'segment':
      return segmentItem(item, v3(v.a), v3(v.b))
    case 'label':
      return textItem(item, v3(v.at), v.s, v.place)
    case 'plane':
      return v.n.length === 2 ? line2dItem(item, v.n, v.d) : planeItem(item, v.n, v.d, planeSize)
    case 'matrix': {
      const r = v.m.length
      const ok = r === v.m[0].length && r >= 2 && r <= 4
      return ok && item.showBasis ? basisItem(item, v.m) : null
    }
    default:
      return null
  }
}

/** Largest coordinate magnitude in the scene — used to size planes. */
export function sceneExtent(items: SceneItem[]): number {
  let e = 0
  const take = (c: number[]) => c.forEach((x) => (e = Math.max(e, Math.abs(x))))
  for (const { value: v } of items) {
    if (v.kind === 'vector' || v.kind === 'point') take(v.c)
    else if (v.kind === 'label') take(v.at)
    else if (v.kind === 'arrow') {
      take(v.from)
      take(v.from.map((x, i) => x + v.v[i]))
    } else if (v.kind === 'segment') {
      take(v.a)
      take(v.b)
    }
  }
  return e
}
