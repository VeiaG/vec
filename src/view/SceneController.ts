// Owns the three.js renderer, both cameras, the grid/axes and the drawn objects.
//
// 2D and 3D share one scene. 3D uses a perspective camera with OrbitControls;
// 2D uses a top-down orthographic camera with pan/zoom only. Switching modes
// animates a "dolly zoom": the camera swings to look straight down while the
// field of view shrinks and the distance grows so the visible height at the
// target stays constant — perspective flattens into an orthographic view.

import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Line2 } from 'three/addons/lines/Line2.js'
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import {
  AXIS_COLORS,
  disposeTree,
  fatLine,
  lineMaterial,
  setLineResolution,
  setSegment,
  toScreen,
  type FrameCtx,
} from './common'
import { buildGrid, gridKey, niceStep, type GridParams } from './grid'
import { LabelLayer } from './labels'
import { buildItem, sceneExtent, type Drawn, type SceneItem } from './objects'

export type Mode = '2d' | '3d'

interface CamState {
  target: THREE.Vector3
  theta: number // polar angle from +Z
  phi: number // azimuth in the XY plane
  fov: number // degrees
  height: number // visible world height at the target
}

interface Anim {
  t0: number
  dur: number
  to: Mode
  a: CamState
  b: CamState
}

const FOV_3D = 45
const FOV_FLAT = 0.6
const DEFAULT_3D = { theta: THREE.MathUtils.degToRad(62), phi: THREE.MathUtils.degToRad(-58) }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
/** phi shifted by a multiple of 2π to be as close as possible to `ref` (shortest rotation). */
const nearestAngle = (phi: number, ref: number) => phi + Math.round((ref - phi) / (2 * Math.PI)) * 2 * Math.PI

function tickText(x: number): string {
  const s = Number(x.toPrecision(10))
  return Math.abs(s) >= 1e5 || (Math.abs(s) < 1e-3 && s !== 0) ? s.toExponential(1) : String(s)
}

export class SceneController {
  onHover?: (id: string | null, x: number, y: number) => void

  private container: HTMLElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  /** Grid and axes: drawn first, without depth, so every object sits on top of them. */
  private bg = new THREE.Scene()
  private persp: THREE.PerspectiveCamera
  private ortho: THREE.OrthographicCamera
  private orthoHeight = 12
  private ctrl3: OrbitControls
  private ctrl2: OrbitControls
  private labels: LabelLayer
  private raycaster = new THREE.Raycaster()
  private w = 1
  private h = 1

  private mode: Mode | null = null
  private anim: Anim | null = null
  private pendingMode: Mode | null = null
  private last3d = { ...DEFAULT_3D }

  private itemsRoot = new THREE.Group()
  private drawn = new Map<string, Drawn>()
  private items: SceneItem[] = []

  private grid: THREE.LineSegments | null = null
  private gridKeyStr = ''
  private gridParams: GridParams | null = null
  private axes: Record<'x' | 'y' | 'z', Line2>
  private axisMats: LineMaterial[] = []
  private dark = false

  private mouse: { x: number; y: number } | null = null
  private dragging = false
  private hoverId: string | null = null
  private dirty = true
  private raf = 0
  private ro: ResizeObserver

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.autoClear = false
    this.renderer.domElement.className = 'absolute inset-0 size-full outline-none'
    container.appendChild(this.renderer.domElement)
    this.labels = new LabelLayer(container)

    // Math convention: Z is up.
    this.persp = new THREE.PerspectiveCamera(FOV_3D, 1, 0.01, 5000)
    this.persp.up.set(0, 0, 1)
    this.ctrl3 = new OrbitControls(this.persp, this.renderer.domElement)
    this.ctrl3.enableDamping = true
    this.ctrl3.dampingFactor = 0.12
    this.ctrl3.zoomToCursor = true

    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000)
    this.ctrl2 = new OrbitControls(this.ortho, this.renderer.domElement)
    this.ctrl2.enableRotate = false
    this.ctrl2.zoomToCursor = true
    this.ctrl2.enableDamping = true
    this.ctrl2.dampingFactor = 0.2
    this.ctrl2.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    this.ctrl2.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }

    for (const c of [this.ctrl3, this.ctrl2]) {
      c.addEventListener('change', () => (this.dirty = true))
      c.addEventListener('start', () => (this.dragging = true))
      c.addEventListener('end', () => (this.dragging = false))
    }

    const mk = (color: string) => {
      const m = lineMaterial(color, 1.6)
      this.axisMats.push(m)
      m.depthWrite = false
      m.transparent = true
      const l = fatLine([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)], m)
      l.renderOrder = 1
      this.bg.add(l)
      return l
    }
    this.axes = { x: mk(AXIS_COLORS.x), y: mk(AXIS_COLORS.y), z: mk(AXIS_COLORS.z) }
    this.scene.add(this.itemsRoot)

    this.resetView('3d')
    this.resetView('2d')

    const el = this.renderer.domElement
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('pointerleave', this.onPointerLeave)
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(container)
    this.resize()
    this.raf = requestAnimationFrame(this.tick)
  }

  // ───────────────────────── public API ─────────────────────────

  setItems(items: SceneItem[]) {
    this.items = items
    for (const d of this.drawn.values()) {
      this.itemsRoot.remove(d.root)
      disposeTree(d.root)
    }
    this.drawn.clear()
    const planeSize = THREE.MathUtils.clamp(sceneExtent(items) * 2 + 2, 6, 40)
    for (const it of items) {
      const d = buildItem(it, planeSize)
      if (!d) continue
      this.drawn.set(it.id, d)
      this.itemsRoot.add(d.root)
    }
    if (this.hoverId && this.drawn.has(this.hoverId)) this.drawn.get(this.hoverId)!.highlight(true)
    else if (this.hoverId) this.setHover(null)
    setLineResolution(this.w, this.h)
    this.dirty = true
  }

  setMode(mode: Mode, animate = true) {
    if (this.mode === mode && !this.anim) return
    if (this.anim) {
      this.pendingMode = mode
      return
    }
    if (this.mode === null || !animate) {
      this.mode = mode
      this.ctrl3.enabled = mode === '3d'
      this.ctrl2.enabled = mode === '2d'
      this.dirty = true
      return
    }
    this.anim = mode === '2d' ? this.animTo2D() : this.animTo3D()
    this.ctrl3.enabled = this.ctrl2.enabled = false
  }

  setTheme(dark: boolean) {
    this.dark = dark
    this.gridKeyStr = '' // force a rebuild with the new colors
    this.dirty = true
  }

  /** Reset the camera of the given mode (default: current one). */
  resetView(mode: Mode | null = this.mode) {
    if (mode === '2d') {
      this.orthoHeight = 12
      this.ortho.zoom = 1
      this.ctrl2.target.set(0, 0, 0)
      this.ortho.position.set(0, 0, 1000)
      this.ortho.lookAt(0, 0, 0)
      this.updateOrtho()
      this.ctrl2.update()
    } else {
      this.last3d = { ...DEFAULT_3D }
      this.applyCam(this.persp, {
        target: new THREE.Vector3(),
        ...DEFAULT_3D,
        fov: FOV_3D,
        height: 10,
      })
      this.persp.up.set(0, 0, 1)
      this.persp.lookAt(0, 0, 0)
      this.ctrl3.target.set(0, 0, 0)
      this.ctrl3.update()
    }
    this.dirty = true
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    const el = this.renderer.domElement
    el.removeEventListener('pointermove', this.onPointerMove)
    el.removeEventListener('pointerleave', this.onPointerLeave)
    this.ctrl2.dispose()
    this.ctrl3.dispose()
    disposeTree(this.scene)
    disposeTree(this.bg)
    this.renderer.dispose()
    el.remove()
    this.labels.dispose()
  }

  // ───────────────────────── camera animation ─────────────────────────

  /** Place a perspective camera on a sphere around `target`, keeping `height` visible at the target. */
  private applyCam(cam: THREE.PerspectiveCamera, s: CamState) {
    const dist = s.height / (2 * Math.tan(THREE.MathUtils.degToRad(s.fov) / 2))
    const st = Math.sin(s.theta)
    const ct = Math.cos(s.theta)
    cam.position.set(
      s.target.x + dist * st * Math.cos(s.phi),
      s.target.y + dist * st * Math.sin(s.phi),
      s.target.z + dist * ct,
    )
    // Screen-up is the direction of decreasing theta; well-defined even at theta = 0.
    cam.up.set(-ct * Math.cos(s.phi), -ct * Math.sin(s.phi), st)
    cam.lookAt(s.target)
    cam.fov = s.fov
    cam.near = dist * 0.01
    cam.far = dist * 100 + 1000
    cam.updateProjectionMatrix()
  }

  private animTo2D(): Anim {
    const target = this.ctrl3.target.clone()
    const off = this.persp.position.clone().sub(target)
    const dist = off.length()
    const theta = Math.acos(THREE.MathUtils.clamp(off.z / dist, -1, 1))
    const phi = Math.atan2(off.y, off.x)
    this.last3d = { theta, phi }
    const height = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.persp.fov) / 2)
    return {
      t0: performance.now(),
      dur: 950,
      to: '2d',
      a: { target, theta, phi, fov: this.persp.fov, height },
      // Looking down from the −Y side puts +Y at the top of the screen.
      b: { target: new THREE.Vector3(target.x, target.y, 0), theta: 0, phi: nearestAngle(-Math.PI / 2, phi), fov: FOV_FLAT, height },
    }
  }

  private animTo3D(): Anim {
    const height = (this.ortho.top - this.ortho.bottom) / this.ortho.zoom
    const target = this.ctrl2.target.clone()
    const phi0 = -Math.PI / 2
    return {
      t0: performance.now(),
      dur: 950,
      to: '3d',
      a: { target, theta: 0, phi: phi0, fov: FOV_FLAT, height },
      b: { target: target.clone(), theta: this.last3d.theta, phi: nearestAngle(this.last3d.phi, phi0), fov: FOV_3D, height },
    }
  }

  private stepAnim(now: number) {
    const an = this.anim!
    const s = Math.min(1, (now - an.t0) / an.dur)
    const e = ease(s)
    const { a, b } = an
    // Interpolate the FOV geometrically so the flattening feels uniform.
    const st: CamState = {
      target: a.target.clone().lerp(b.target, e),
      theta: THREE.MathUtils.lerp(a.theta, b.theta, e),
      phi: THREE.MathUtils.lerp(a.phi, b.phi, e),
      fov: a.fov * (b.fov / a.fov) ** e,
      height: THREE.MathUtils.lerp(a.height, b.height, e),
    }
    this.applyCam(this.persp, st)
    if (s < 1) return

    this.anim = null
    this.mode = an.to
    if (an.to === '2d') {
      this.orthoHeight = st.height
      this.ortho.zoom = 1
      this.ortho.position.set(st.target.x, st.target.y, 1000)
      this.ortho.up.set(0, 1, 0)
      this.ortho.lookAt(st.target.x, st.target.y, 0)
      this.updateOrtho()
      this.ctrl2.target.set(st.target.x, st.target.y, 0)
      this.ctrl2.update()
      this.ctrl2.enabled = true
    } else {
      this.persp.up.set(0, 0, 1)
      this.persp.lookAt(st.target)
      this.ctrl3.target.copy(st.target)
      this.ctrl3.update()
      this.ctrl3.enabled = true
    }
    if (this.pendingMode && this.pendingMode !== this.mode) {
      const m = this.pendingMode
      this.pendingMode = null
      this.setMode(m)
    }
    this.pendingMode = null
  }

  // ───────────────────────── frame ─────────────────────────

  private get camera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.mode === '2d' && !this.anim ? this.ortho : this.persp
  }

  /** 0 = full perspective 3D, 1 = flat top-down 2D. */
  private get flat(): number {
    if (this.camera === this.ortho) return 1
    return THREE.MathUtils.clamp((FOV_3D - this.persp.fov) / (FOV_3D - FOV_FLAT), 0, 1)
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick)
    if (this.anim) {
      this.stepAnim(now)
      this.dirty = true
    } else {
      const c = this.mode === '2d' ? this.ctrl2 : this.ctrl3
      if (c.update()) this.dirty = true
    }
    if (this.dirty) {
      this.dirty = false
      this.render()
      if (this.mouse) this.updateHover()
    }
  }

  private frameCtx(): FrameCtx {
    const camera = this.camera
    camera.updateMatrixWorld()
    return { camera, w: this.w, h: this.h, labels: this.labels, flat: this.flat, raycaster: this.raycaster }
  }

  private render() {
    const ctx = this.frameCtx()
    this.labels.begin()
    this.updateGridAndAxes(ctx)
    for (const d of this.drawn.values()) d.frame(ctx)
    this.labels.end()
    this.renderer.clear()
    this.renderer.render(this.bg, ctx.camera)
    this.renderer.render(this.scene, ctx.camera)
  }

  /** Visible world height at the focus point and the focus point itself. */
  private view(): { height: number; target: THREE.Vector3 } {
    if (this.camera === this.ortho) {
      return { height: (this.ortho.top - this.ortho.bottom) / this.ortho.zoom, target: this.ctrl2.target }
    }
    const target = this.anim ? this.anim.a.target.clone().lerp(this.anim.b.target, ease(Math.min(1, (performance.now() - this.anim.t0) / this.anim.dur))) : this.ctrl3.target
    const dist = this.persp.position.distanceTo(target)
    return { height: 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.persp.fov) / 2), target }
  }

  private updateGridAndAxes(ctx: FrameCtx) {
    const { height, target } = this.view()
    const aspect = this.w / this.h
    const major = niceStep(height / 9)
    const mant = Math.round(major / 10 ** Math.floor(Math.log10(major)))
    const minor = major / (mant === 2 ? 4 : 5)
    const flat = ctx.flat > 0.5
    const halfDiag = (height / 2) * Math.hypot(1, aspect)
    const extent = flat ? (Math.ceil(halfDiag / major) + 2) * major : major * 14
    const g: GridParams = {
      cx: Math.round(target.x / major) * major,
      cy: Math.round(target.y / major) * major,
      extent,
      major,
      minor,
      fade: !flat,
    }
    const key = gridKey(g) + this.dark
    if (key !== this.gridKeyStr) {
      if (this.grid) {
        this.bg.remove(this.grid)
        this.grid.geometry.dispose()
        ;(this.grid.material as THREE.Material).dispose()
      }
      const minorC = new THREE.Color(this.dark ? '#1d1d1f' : '#ededed')
      const majorC = new THREE.Color(this.dark ? '#323236' : '#d0d0d0')
      this.grid = buildGrid(g, minorC, majorC)
      this.bg.add(this.grid)
      this.gridKeyStr = key
      this.gridParams = g
      const E = (n: number) => new THREE.Vector3(...([0, 0, 0].map((_, i) => (i === n ? 1 : 0)) as [number, number, number]))
      setSegment(this.axes.x, E(0).multiplyScalar(g.cx - extent), E(0).multiplyScalar(g.cx + extent))
      setSegment(this.axes.y, E(1).multiplyScalar(g.cy - extent), E(1).multiplyScalar(g.cy + extent))
      setSegment(this.axes.z, E(2).multiplyScalar(-major * 7), E(2).multiplyScalar(major * 7))
    }
    // The Z axis fades out as the view flattens.
    this.axisMats[2].opacity = 1 - ctx.flat
    this.axes.z.visible = ctx.flat < 0.98

    this.axisLabels(ctx, height, target, aspect)
  }

  private axisLabels(ctx: FrameCtx, height: number, target: THREE.Vector3, aspect: number) {
    const g = this.gridParams!
    const major = g.major
    const P = (x: number, y: number, z: number) => toScreen(ctx, new THREE.Vector3(x, y, z))
    if (ctx.flat > 0.5) {
      // 2D: numbers along the axes, pinned to the screen edge when the axis is off-screen.
      const halfW = (height / 2) * aspect
      const x0 = Math.ceil((target.x - halfW) / major)
      const x1 = Math.floor((target.x + halfW) / major)
      for (let k = x0; k <= x1; k++) {
        if (k === 0) continue
        const s = P(k * major, 0, 0)
        if (!s) continue
        ctx.labels.add(tickText(k * major), s.x, THREE.MathUtils.clamp(s.y + 12, 10, ctx.h - 10), { align: 'center', className: 'vp-label vp-tick' })
      }
      const y0 = Math.ceil((target.y - height / 2) / major)
      const y1 = Math.floor((target.y + height / 2) / major)
      for (let k = y0; k <= y1; k++) {
        if (k === 0) continue
        const s = P(0, k * major, 0)
        if (!s) continue
        ctx.labels.add(tickText(k * major), THREE.MathUtils.clamp(s.x - 6, 30, ctx.w - 4), s.y, { align: 'right', className: 'vp-label vp-tick' })
      }
      const o = P(0, 0, 0)
      if (o) ctx.labels.add('0', o.x - 6, o.y + 12, { align: 'right', className: 'vp-label vp-tick' })
      return
    }
    // 3D: a few ticks near the origin plus axis names.
    const n = 5
    for (let k = -n; k <= n; k++) {
      if (k === 0) continue
      for (const [ax, p] of [
        ['x', [k * major, 0, 0]],
        ['y', [0, k * major, 0]],
        ['z', [0, 0, k * major]],
      ] as const) {
        const s = P(p[0], p[1], p[2])
        if (s) ctx.labels.add(tickText(k * major), s.x + (ax === 'z' ? 8 : 0), s.y + (ax === 'z' ? 0 : 10), { align: ax === 'z' ? 'left' : 'center', className: 'vp-label vp-tick' })
      }
    }
    for (const [ax, p] of [
      ['x', [(n + 1.2) * major, 0, 0]],
      ['y', [0, (n + 1.2) * major, 0]],
      ['z', [0, 0, (n + 1.2) * major]],
    ] as const) {
      const s = P(p[0], p[1], p[2])
      if (s) ctx.labels.add(ax, s.x, s.y, { align: 'center', className: 'vp-label vp-axis', color: AXIS_COLORS[ax] })
    }
  }

  // ───────────────────────── hover ─────────────────────────

  private onPointerMove = (e: PointerEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top }
    if (this.dragging || e.buttons) {
      if (this.hoverId) this.setHover(null)
      return
    }
    this.updateHover()
  }

  private onPointerLeave = () => {
    this.mouse = null
    this.setHover(null)
  }

  private updateHover() {
    if (!this.mouse || this.dragging || this.anim) return
    const ctx = this.frameCtx()
    let best: string | null = null
    let bestD = 9 // px threshold
    for (const [id, d] of this.drawn) {
      const dist = d.hit(ctx, this.mouse.x, this.mouse.y)
      if (dist < bestD) {
        bestD = dist
        best = id
      }
    }
    this.setHover(best)
  }

  private setHover(id: string | null) {
    if (id !== this.hoverId) {
      if (this.hoverId) this.drawn.get(this.hoverId)?.highlight(false)
      if (id) this.drawn.get(id)?.highlight(true)
      this.hoverId = id
      this.dirty = true
      this.renderer.domElement.style.cursor = id ? 'pointer' : ''
    }
    this.onHover?.(id, this.mouse?.x ?? 0, this.mouse?.y ?? 0)
  }

  // ───────────────────────── sizing ─────────────────────────

  private updateOrtho() {
    const aspect = this.w / this.h
    const hh = this.orthoHeight / 2
    this.ortho.left = -hh * aspect
    this.ortho.right = hh * aspect
    this.ortho.top = hh
    this.ortho.bottom = -hh
    this.ortho.updateProjectionMatrix()
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.w = w
    this.h = h
    this.renderer.setSize(w, h, false)
    this.persp.aspect = w / h
    this.persp.updateProjectionMatrix()
    this.updateOrtho()
    setLineResolution(w, h)
    this.gridKeyStr = ''
    this.dirty = true
  }

  /** Items currently shown (for tooltips). */
  get currentItems() {
    return this.items
  }
}
