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
import { AXIS_COLORS, disposeTree, fatLine, lineMaterial, setLineResolution, setSegment, toScreen, type FrameCtx } from './common'
import { buildGrid, gridKey, niceStep, type GridParams } from './grid'
import { LabelLayer } from './labels'
import { buildItem, sceneExtent, type Drawn, type SceneItem } from './objects'
import { faceAngles, ViewCube, type Face } from './viewCube'

export type Mode = '2d' | '3d'
export type Projection = 'persp' | 'ortho'
/** Which way is up in 3D, and handedness. 2D always shows the XY plane. */
export type Coords = 'z-up' | 'y-up' | 'y-up-left'
type GridPlane = 'xy' | 'xz' | 'yz'

/** World axes spanned by each grid plane, and the rotation from the grid's local XY into it. */
const PLANES: Record<GridPlane, { axes: [number, number]; basis: THREE.Matrix4 }> = {
  xy: { axes: [0, 1], basis: new THREE.Matrix4() },
  xz: { axes: [0, 2], basis: new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)) },
  yz: { axes: [1, 2], basis: new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)) },
}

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
  /** Set for 2D ⇄ 3D transitions; camera-only moves (view cube, projection) leave it out. */
  to?: Mode
  /** View-cube snaps: the projection to return to once the user orbits away. */
  restore?: Projection
  a: CamState
  b: CamState
}

const FOV_3D = 45
const FOV_FLAT = 0.6
const DEFAULT_3D = { theta: THREE.MathUtils.degToRad(62), phi: THREE.MathUtils.degToRad(-58) }

/** Drop OrbitControls' leftover damping momentum (private fields, stable across three releases). */
function killMomentum(c: OrbitControls) {
  const any = c as unknown as { _sphericalDelta?: THREE.Spherical; _panOffset?: THREE.Vector3; _scale?: number }
  any._sphericalDelta?.set(0, 0, 0)
  any._panOffset?.set(0, 0, 0)
  if (any._scale !== undefined) any._scale = 1
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
/** phi shifted by a multiple of 2π to be as close as possible to `ref` (shortest rotation). */
const nearestAngle = (phi: number, ref: number) => phi + Math.round((ref - phi) / (2 * Math.PI)) * 2 * Math.PI

function tickText(x: number): string {
  const s = Number(x.toPrecision(10))
  return Math.abs(s) >= 1e5 || (Math.abs(s) < 1e-3 && s !== 0) ? s.toExponential(1) : String(s)
}

export class SceneController {
  onHover?: (id: string | null, x: number, y: number) => void
  /** Fired when the controller itself changes the projection (e.g. a view-cube click). */
  onProjectionChange?: (p: Projection) => void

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
  /** 3D "orthographic" is a perspective camera with a tiny FOV far away: visually parallel, and it animates smoothly. */
  private projection: Projection = 'persp'
  private cube: ViewCube
  private gridPlane: GridPlane = 'xy'
  /** Set while the camera sits on a view-cube face (direction it looks along + projection to restore). */
  private snapped: { dir: THREE.Vector3; restore: Projection } | null = null
  /** Non-blocking FOV change that runs while OrbitControls stays live (used when leaving a face view). */
  private fovTween: { t0: number; from: number; to: number; height: number } | null = null

  /**
   * The scene itself is Z-up (cameras, orbiting, grid, view cube). Objects and axes hang under
   * roots whose matrix maps data coordinates into it: identity for Z up, a quarter turn about X
   * for Y up (plus a mirror of Z for left-handed). It turns in step with 2D ⇄ 3D transitions,
   * since 2D always shows the XY plane from above.
   */
  private coords: Coords = 'z-up'
  private world = new THREE.Matrix4()
  private worldInv = new THREE.Matrix4()
  private axesRoot = new THREE.Group()
  /** Cameras in data coordinates, handed to objects for screen math (see FrameCtx.camera). */
  private proxy = { persp: new THREE.PerspectiveCamera(), ortho: new THREE.OrthographicCamera() }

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
    this.cube = new ViewCube(container)
    this.cube.onPick = (f) => this.snapTo(f)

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
      this.axesRoot.add(l)
      return l
    }
    this.axes = { x: mk(AXIS_COLORS.x), y: mk(AXIS_COLORS.y), z: mk(AXIS_COLORS.z) }
    this.itemsRoot.matrixAutoUpdate = this.axesRoot.matrixAutoUpdate = false
    this.bg.add(this.axesRoot)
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
    if (this.mode === mode) return
    this.snapped = null
    this.fovTween = null
    if (this.mode === null || !animate) {
      this.mode = mode
      this.ctrl3.enabled = mode === '3d'
      this.ctrl2.enabled = mode === '2d'
      // A projection chosen before the first mode (e.g. restored 'ortho') applies now.
      if (mode === '3d' && this.persp.fov !== this.fov3) {
        this.applyCam(this.persp, { ...this.perspState(), fov: this.fov3 })
        this.finish3D(this.ctrl3.target.clone())
      }
      this.dirty = true
      return
    }
    this.anim = mode === '2d' ? this.animTo2D() : this.animTo3D()
    this.ctrl3.enabled = this.ctrl2.enabled = false
  }

  setProjection(p: Projection, animate = true) {
    if (p === this.projection) return
    this.projection = p
    this.snapped = null
    this.fovTween = null
    // In 2D (or mid-transition) the new FOV is picked up by the next move into 3D.
    if (this.mode !== '3d' || this.anim) return
    if (!animate) {
      this.applyCam(this.persp, { ...this.perspState(), fov: this.fov3 })
      this.finish3D(this.ctrl3.target.clone())
      return
    }
    const a = this.perspState()
    this.startAnim({ a, b: { ...a, target: a.target.clone(), fov: this.fov3 } }, 600)
  }

  /** Look straight at a face of the view cube, switching to orthographic. */
  snapTo(face: Face) {
    if (this.mode !== '3d' || this.anim) return
    const a = this.perspState()
    const { theta, phi } = faceAngles(face)
    // Hopping between faces keeps the projection from before the first snap.
    const restore = this.snapped?.restore ?? this.projection
    this.snapped = null
    this.fovTween = null
    if (this.projection !== 'ortho') {
      this.projection = 'ortho'
      this.onProjectionChange?.('ortho')
    }
    const b = { target: a.target.clone(), theta, phi: nearestAngle(phi, a.phi), fov: FOV_FLAT, height: a.height }
    this.startAnim({ a, b, restore }, 700)
  }

  /** Id of the object under a pixel (relative to the viewport), if any. */
  pick(x: number, y: number): string | null {
    const ctx = this.frameCtx()
    let best: string | null = null
    let bestD = 9
    for (const [id, d] of this.drawn) {
      const dist = d.hit(ctx, x, y)
      if (dist < bestD) {
        bestD = dist
        best = id
      }
    }
    return best
  }

  /** World point under a pixel on the current grid plane, rounded to the minor grid step. */
  worldAt(x: number, y: number): number[] | null {
    const ctx = this.frameCtx()
    this.raycaster.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), ctx.camera)
    const n = new THREE.Vector3(0, 0, 1).applyMatrix4(PLANES[this.gridPlane].basis).transformDirection(this.worldInv)
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane(n, 0), new THREE.Vector3())
    if (!hit) return null
    const step = this.gridParams?.minor ?? 0.1
    const snap = (v: number) => Number((Math.round(v / step) * step).toPrecision(10))
    const p = [snap(hit.x), snap(hit.y), snap(hit.z)]
    return this.mode === '2d' ? p.slice(0, 2) : p
  }

  get is3D() {
    return this.mode === '3d'
  }

  setCoords(c: Coords) {
    if (c === this.coords) return
    this.coords = c
    this.gridKeyStr = ''
    this.dirty = true
  }

  setTheme(dark: boolean) {
    this.cube.setTheme(dark)
    this.dark = dark
    this.gridKeyStr = '' // force a rebuild with the new colors
    this.dirty = true
  }

  /** Reset the camera of the given mode (default: current one). */
  resetView(mode: Mode | null = this.mode) {
    this.snapped = null
    this.fovTween = null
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
        fov: this.fov3,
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
    this.cube.dispose()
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
    cam.position.set(s.target.x + dist * st * Math.cos(s.phi), s.target.y + dist * st * Math.sin(s.phi), s.target.z + dist * ct)
    // Screen-up is the direction of decreasing theta; well-defined even at theta = 0.
    cam.up.set(-ct * Math.cos(s.phi), -ct * Math.sin(s.phi), st)
    cam.lookAt(s.target)
    cam.fov = s.fov
    cam.near = dist * 0.01
    cam.far = dist * 100 + 1000
    cam.updateProjectionMatrix()
  }

  private get fov3() {
    return this.projection === 'ortho' ? FOV_FLAT : FOV_3D
  }

  /** Current 3D camera as spherical angles around the orbit target. */
  private perspState(): CamState {
    const target = this.ctrl3.target.clone()
    const off = this.persp.position.clone().sub(target)
    const dist = off.length()
    return {
      target,
      theta: Math.acos(THREE.MathUtils.clamp(off.z / dist, -1, 1)),
      phi: Math.atan2(off.y, off.x),
      fov: this.persp.fov,
      height: 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.persp.fov) / 2),
    }
  }

  private startAnim(an: Omit<Anim, 't0' | 'dur'>, dur: number) {
    this.anim = { ...an, t0: performance.now(), dur }
    this.ctrl3.enabled = this.ctrl2.enabled = false
    this.dirty = true
  }

  private animTo2D(): Anim {
    const { target, theta, phi, height } = this.perspState()
    this.last3d = { theta, phi }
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
      b: { target: target.clone(), theta: this.last3d.theta, phi: nearestAngle(this.last3d.phi, phi0), fov: this.fov3, height },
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
    this.mode = an.to ?? this.mode
    if (this.mode === '2d') {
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
      this.finish3D(st.target)
      if (an.restore) this.snapped = { dir: this.persp.getWorldDirection(new THREE.Vector3()), restore: an.restore }
    }
    if (this.pendingMode && this.pendingMode !== this.mode) {
      const m = this.pendingMode
      this.pendingMode = null
      this.setMode(m)
      return
    }
    this.pendingMode = null
    // Persp/Ortho clicked mid-animation: the animation ended on the old FOV — carry on to the new one.
    if (this.mode === '3d' && Math.abs(this.persp.fov - this.fov3) > 1e-3) {
      this.snapped = null
      const a = this.perspState()
      this.startAnim({ a, b: { ...a, target: a.target.clone(), fov: this.fov3 } }, 450)
    }
  }

  /** Hand the perspective camera back to OrbitControls (which needs Z as its up vector). */
  private finish3D(target: THREE.Vector3) {
    this.persp.up.set(0, 0, 1)
    this.persp.lookAt(target)
    this.ctrl3.target.copy(target)
    killMomentum(this.ctrl3)
    this.ctrl3.update()
    this.ctrl3.enabled = this.mode === '3d'
    this.dirty = true
  }

  // ───────────────────────── frame ─────────────────────────

  private get camera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.mode === '2d' && !this.anim ? this.ortho : this.persp
  }

  /** 0 = 3D, 1 = 2D; in between while a 2D ⇄ 3D transition runs. */
  private get flat(): number {
    const an = this.anim
    if (an?.to) {
      const e = ease(Math.min(1, (performance.now() - an.t0) / an.dur))
      return an.to === '2d' ? e : 1 - e
    }
    return this.mode === '2d' ? 1 : 0
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick)
    if (this.anim) {
      this.stepAnim(now)
      this.dirty = true
    } else {
      const c = this.mode === '2d' ? this.ctrl2 : this.ctrl3
      if (c.update()) this.dirty = true
      if (this.mode === '3d') this.followFace(now)
    }
    if (this.dirty) {
      this.dirty = false
      this.render()
      if (this.mouse) this.updateHover()
    }
  }

  /**
   * Leaving a view-cube face by orbiting brings back the projection used before
   * the snap. Panning and zooming keep the face view (the direction is unchanged).
   */
  private followFace(now: number) {
    if (this.snapped) {
      const d = this.persp.getWorldDirection(new THREE.Vector3())
      if (d.dot(this.snapped.dir) < Math.cos(THREE.MathUtils.degToRad(0.3))) {
        const p = this.snapped.restore
        this.snapped = null
        if (p !== this.projection) {
          this.projection = p
          this.onProjectionChange?.(p)
          const { height } = this.perspState()
          this.fovTween = { t0: now, from: this.persp.fov, to: this.fov3, height }
        }
      }
    }
    const tw = this.fovTween
    if (!tw) return
    const s = Math.min(1, (now - tw.t0) / 450)
    const fov = tw.from * (tw.to / tw.from) ** ease(s)
    // Keep the visible height at the target constant while the FOV changes (dolly zoom).
    const t = this.ctrl3.target
    const dir = this.persp.position.clone().sub(t).normalize()
    this.persp.position.copy(t).addScaledVector(dir, tw.height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)))
    this.persp.fov = fov
    this.persp.updateProjectionMatrix()
    this.dirty = true
    if (s >= 1) this.fovTween = null
  }

  /** Data → scene matrix for the current coordinate system, `flat` of the way into 2D. */
  private updateWorld(flat: number) {
    const m = this.world.identity()
    if (this.coords !== 'z-up') {
      m.makeRotationX(((1 - flat) * Math.PI) / 2)
      if (this.coords === 'y-up-left') m.multiply(new THREE.Matrix4().makeScale(1, 1, -1))
    }
    this.worldInv.copy(m).invert()
    for (const g of [this.itemsRoot, this.axesRoot]) {
      g.matrix.copy(m)
      g.matrixWorldNeedsUpdate = true
    }
  }

  /** The data axis (0–2) that lies along scene axis `j`. */
  private dataAxis(j: number): number {
    const e = this.world.elements
    let best = 0
    for (let i = 1; i < 3; i++) if (Math.abs(e[i * 4 + j]) > Math.abs(e[best * 4 + j])) best = i
    return best
  }

  private frameCtx(): FrameCtx {
    const camera = this.camera
    camera.updateMatrixWorld()
    const flat = this.flat
    this.updateWorld(flat)
    const proxy = camera instanceof THREE.PerspectiveCamera ? this.proxy.persp.copy(camera) : this.proxy.ortho.copy(camera)
    proxy.matrixWorld.multiplyMatrices(this.worldInv, camera.matrixWorld)
    proxy.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, this.world)
    return { camera: proxy, world: this.world, w: this.w, h: this.h, labels: this.labels, flat, raycaster: this.raycaster, dark: this.dark }
  }

  private render() {
    if (!this.anim && this.mode === '3d') {
      // Keep clip planes proportional to the orbit distance (it changes a lot in ortho mode).
      const dist = this.persp.position.distanceTo(this.ctrl3.target)
      this.persp.near = dist * 0.01
      this.persp.far = dist * 100 + 1000
      this.persp.updateProjectionMatrix()
    }
    const ctx = this.frameCtx()
    this.cube.setVisible(1 - ctx.flat)
    if (this.camera === this.persp) this.cube.sync(this.persp.quaternion)
    this.labels.begin()
    this.updateGridAndAxes(ctx)
    for (const d of this.drawn.values()) d.frame(ctx)
    this.labels.end()
    this.renderer.clear()
    this.renderer.render(this.bg, this.camera)
    this.renderer.render(this.scene, this.camera)
  }

  /** Visible world height at the focus point and the focus point itself. */
  private view(): { height: number; target: THREE.Vector3 } {
    if (this.camera === this.ortho) {
      return { height: (this.ortho.top - this.ortho.bottom) / this.ortho.zoom, target: this.ctrl2.target }
    }
    const target = this.anim
      ? this.anim.a.target.clone().lerp(this.anim.b.target, ease(Math.min(1, (performance.now() - this.anim.t0) / this.anim.dur)))
      : this.ctrl3.target
    const dist = this.persp.position.distanceTo(target)
    return { height: 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.persp.fov) / 2), target }
  }

  /**
   * Which plane the grid lies in: XY normally; in an axis-aligned orthographic
   * 3D view (front/side), the plane facing the camera, like CAD tools do.
   */
  private pickGridPlane(ctx: FrameCtx): { plane: GridPlane; planar: boolean } {
    if (ctx.flat > 0.5) return { plane: 'xy', planar: true }
    if (this.projection !== 'ortho' || this.persp.fov > 2) return { plane: 'xy', planar: false }
    const d = new THREE.Vector3()
    this.persp.getWorldDirection(d)
    if (Math.abs(d.z) > 0.9995) return { plane: 'xy', planar: true }
    if (Math.abs(d.y) > 0.9995) return { plane: 'xz', planar: true }
    if (Math.abs(d.x) > 0.9995) return { plane: 'yz', planar: true }
    return { plane: 'xy', planar: false }
  }

  private updateGridAndAxes(ctx: FrameCtx) {
    const { height, target } = this.view()
    const aspect = this.w / this.h
    const major = niceStep(height / 9)
    const mant = Math.round(major / 10 ** Math.floor(Math.log10(major)))
    const minor = major / (mant === 2 ? 4 : 5)
    const { plane, planar } = this.pickGridPlane(ctx)
    const [pa, pb] = PLANES[plane].axes
    const t = target.toArray()
    const snap = (v: number) => Math.round(v / major) * major
    const halfDiag = (height / 2) * Math.hypot(1, aspect)
    // Planar views cover the screen evenly; perspective views fade out toward the horizon.
    const extent = planar ? (Math.ceil(halfDiag / major) + 2) * major : major * 14
    const g: GridParams = { cx: snap(t[pa]), cy: snap(t[pb]), extent, major, minor, fade: !planar }
    // Axes and labels work in data coordinates: the target, and the data axes along the grid plane.
    const td = target.clone().applyMatrix4(this.worldInv).toArray()
    const up = this.dataAxis(2)
    const key = `${gridKey(g)}|${plane}|${this.dark}|${this.coords}|${up}`
    if (key !== this.gridKeyStr) {
      if (this.grid) {
        this.bg.remove(this.grid)
        this.grid.geometry.dispose()
        ;(this.grid.material as THREE.Material).dispose()
      }
      const minorC = new THREE.Color(this.dark ? '#1d1d1f' : '#ededed')
      const majorC = new THREE.Color(this.dark ? '#323236' : '#d0d0d0')
      this.grid = buildGrid(g, minorC, majorC)
      this.grid.quaternion.setFromRotationMatrix(PLANES[plane].basis)
      this.bg.add(this.grid)
      this.gridKeyStr = key
      this.gridParams = g
      this.gridPlane = plane
      // Each axis spans the visible range around the target (the vertical one stays short in perspective).
      const axisSeg = (i: number) => {
        const [lo, hi] = !planar && i === up ? [-major * 7, major * 7] : [snap(td[i]) - extent, snap(td[i]) + extent]
        const a = new THREE.Vector3()
        const b = new THREE.Vector3()
        a.setComponent(i, lo)
        b.setComponent(i, hi)
        return [a, b] as const
      }
      setSegment(this.axes.x, ...axisSeg(0))
      setSegment(this.axes.y, ...axisSeg(1))
      setSegment(this.axes.z, ...axisSeg(2))
    }
    // The Z axis fades out as the view flattens into 2D.
    this.axisMats[2].opacity = 1 - ctx.flat
    this.axes.z.visible = ctx.flat < 0.98

    if (planar) this.planarLabels(ctx, height, td, aspect, this.dataAxis(pa), this.dataAxis(pb))
    else this.perspectiveLabels(ctx)
  }

  /** Numbers along the two in-plane axes, pinned to the screen edge when an axis is off-screen. */
  private planarLabels(ctx: FrameCtx, height: number, t: number[], aspect: number, pa: number, pb: number) {
    const major = this.gridParams!.major
    // Whichever plane axis runs more horizontally on screen gets the bottom labels.
    const right = new THREE.Vector3().setFromMatrixColumn(ctx.camera.matrixWorld, 0).toArray()
    const [h, v] = Math.abs(right[pa]) >= Math.abs(right[pb]) ? [pa, pb] : [pb, pa]
    const at = (axis: number, val: number) => {
      const p = new THREE.Vector3()
      p.setComponent(axis, val)
      return toScreen(ctx, p)
    }
    const halfW = (height / 2) * aspect
    for (let k = Math.ceil((t[h] - halfW) / major); k <= Math.floor((t[h] + halfW) / major); k++) {
      const s = k !== 0 && at(h, k * major)
      if (s) ctx.labels.add(tickText(k * major), s.x, THREE.MathUtils.clamp(s.y + 12, 10, ctx.h - 10), { align: 'center', className: 'vp-label vp-tick' })
    }
    for (let k = Math.ceil((t[v] - height / 2) / major); k <= Math.floor((t[v] + height / 2) / major); k++) {
      const s = k !== 0 && at(v, k * major)
      if (s) ctx.labels.add(tickText(k * major), THREE.MathUtils.clamp(s.x - 6, 30, ctx.w - 4), s.y, { align: 'right', className: 'vp-label vp-tick' })
    }
    const o = at(0, 0)
    if (o) ctx.labels.add('0', o.x - 6, o.y + 12, { align: 'right', className: 'vp-label vp-tick' })
    // Axis names at the screen edges.
    const names = ['x', 'y', 'z'] as const
    const end = (axis: number, val: number) => at(axis, val)
    const hs = end(h, t[h] + halfW * (right[h] >= 0 ? 0.97 : -0.97))
    if (hs)
      ctx.labels.add(names[h], hs.x, THREE.MathUtils.clamp(hs.y - 12, 12, ctx.h - 24), {
        align: 'center',
        className: 'vp-label vp-axis',
        color: AXIS_COLORS[names[h]],
      })
    const up = new THREE.Vector3().setFromMatrixColumn(ctx.camera.matrixWorld, 1).toArray()
    const vs = end(v, t[v] + (height / 2) * (up[v] >= 0 ? 0.95 : -0.95))
    if (vs)
      ctx.labels.add(names[v], THREE.MathUtils.clamp(vs.x + 12, 40, ctx.w - 12), vs.y, {
        align: 'left',
        className: 'vp-label vp-axis',
        color: AXIS_COLORS[names[v]],
      })
  }

  /** 3D perspective: a few ticks near the origin plus axis names. */
  private perspectiveLabels(ctx: FrameCtx) {
    const major = this.gridParams!.major
    const P = (x: number, y: number, z: number) => toScreen(ctx, new THREE.Vector3(x, y, z))
    const n = 5
    for (let k = -n; k <= n; k++) {
      if (k === 0) continue
      for (const [ax, p] of [
        ['x', [k * major, 0, 0]],
        ['y', [0, k * major, 0]],
        ['z', [0, 0, k * major]],
      ] as const) {
        const s = P(p[0], p[1], p[2])
        if (s)
          ctx.labels.add(tickText(k * major), s.x + (ax === 'z' ? 8 : 0), s.y + (ax === 'z' ? 0 : 10), {
            align: ax === 'z' ? 'left' : 'center',
            className: 'vp-label vp-tick',
          })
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
