// Orientation cube in the corner of the 3D view. It mirrors the main camera's
// rotation; clicking a face asks the scene to look straight at that face.
// While the camera looks straight at a face, small tabs around the cube show
// the four neighbouring faces (in their on-screen directions) for one-click hops.

import * as THREE from 'three'
import { AXIS_COLORS } from './common'

export type Face = 'right' | 'left' | 'top' | 'bottom' | 'front' | 'back'

/**
 * BoxGeometry material order is +X, −X, +Y, −Y, +Z, −Z. The cube is built Y-up
 * and rotated +90° about X into our Z-up world, so its +Y face becomes TOP,
 * +Z becomes FRONT (−Y) and −Z becomes BACK (+Y).
 */
const FACES: Face[] = ['right', 'left', 'top', 'bottom', 'front', 'back']
const FACE_COLOR: Record<Face, string> = {
  right: AXIS_COLORS.x,
  left: AXIS_COLORS.x,
  front: AXIS_COLORS.y,
  back: AXIS_COLORS.y,
  top: AXIS_COLORS.z,
  bottom: AXIS_COLORS.z,
}

/** Outward normal of each face in world (Z-up) coordinates. */
const FACE_NORMAL: Record<Face, THREE.Vector3> = {
  right: new THREE.Vector3(1, 0, 0),
  left: new THREE.Vector3(-1, 0, 0),
  back: new THREE.Vector3(0, 1, 0),
  front: new THREE.Vector3(0, -1, 0),
  top: new THREE.Vector3(0, 0, 1),
  bottom: new THREE.Vector3(0, 0, -1),
}

/** The face whose normal is closest to `v`, and how close (cosine). */
function nearestFace(v: THREE.Vector3): [Face, number] {
  let best: Face = 'top'
  let bestDot = -Infinity
  for (const f of Object.keys(FACE_NORMAL) as Face[]) {
    const d = FACE_NORMAL[f].dot(v)
    if (d > bestDot) {
      bestDot = d
      best = f
    }
  }
  return [best, bestDot]
}

const SIZE = 104
const MARGIN = 0
/** Half the on-screen size of a face seen head-on: cube 1.2 wide in a 2.2-wide ortho frustum. */
const FACE_HALF = (SIZE / 2) * (1.2 / 2.2)
const TAB_GAP = 3
type Side = 'up' | 'down' | 'left' | 'right'

export class ViewCube {
  readonly el: HTMLDivElement
  onPick?: (face: Face) => void
  private canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1.1, 1.1, 1.1, -1.1, 0.1, 10)
  private mesh: THREE.Mesh
  private mats: THREE.MeshBasicMaterial[]
  private edges: THREE.LineSegments
  private hovered = -1
  private quat = new THREE.Quaternion(NaN, 0, 0, 0)
  private raycaster = new THREE.Raycaster()
  private tabs: Record<Side, HTMLButtonElement>

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'pointer-events-none absolute top-12 right-3 transition-opacity duration-300 select-none'
    this.el.style.width = this.el.style.height = `${SIZE + 2 * MARGIN}px`
    parent.appendChild(this.el)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(SIZE, SIZE)
    this.canvas = this.renderer.domElement
    this.canvas.className = 'pointer-events-auto absolute cursor-pointer'
    this.canvas.style.left = this.canvas.style.top = `${MARGIN}px`
    this.el.appendChild(this.canvas)

    this.tabs = {
      up: this.makeTab('up'),
      down: this.makeTab('down'),
      left: this.makeTab('left'),
      right: this.makeTab('right'),
    }

    this.mats = FACES.map(() => new THREE.MeshBasicMaterial())
    const geo = new THREE.BoxGeometry(1.2, 1.2, 1.2)
    this.mesh = new THREE.Mesh(geo, this.mats)
    this.mesh.rotation.x = Math.PI / 2
    this.edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial())
    this.edges.rotation.x = Math.PI / 2
    this.scene.add(this.mesh, this.edges)
    this.setTheme(false)

    this.canvas.addEventListener('pointermove', this.onMove)
    this.canvas.addEventListener('pointerleave', this.onLeave)
    this.canvas.addEventListener('click', this.onClick)
  }

  /** A small tab beside the cube; its face is assigned on every sync. */
  private makeTab(side: Side): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    const horizontal = side === 'up' || side === 'down'
    const long = Math.round(FACE_HALF * 2)
    const short = 14
    // Hug the face: tabs sit TAB_GAP px outside the face edges, not the canvas edges.
    const c = MARGIN + SIZE / 2
    const near = c - FACE_HALF - TAB_GAP - short
    const far = c + FACE_HALF + TAB_GAP
    b.className =
      'vp-cube-tab pointer-events-auto absolute hidden items-center justify-center rounded-[4px] text-[8px] font-bold tracking-wide'
    Object.assign(b.style, {
      width: `${horizontal ? long : short}px`,
      height: `${horizontal ? short : long}px`,
      left: `${horizontal ? c - long / 2 : side === 'left' ? near : far}px`,
      top: `${!horizontal ? c - long / 2 : side === 'up' ? near : far}px`,
      writingMode: horizontal ? '' : 'vertical-rl',
      transform: side === 'left' ? 'rotate(180deg)' : '',
    })
    b.addEventListener('click', () => {
      const f = b.dataset.face as Face | undefined
      if (f) this.onPick?.(f)
    })
    this.el.appendChild(b)
    return b
  }

  setTheme(dark: boolean) {
    FACES.forEach((f, i) => {
      this.mats[i].map?.dispose()
      this.mats[i].map = faceTexture(f, dark)
      this.mats[i].needsUpdate = true
    })
    ;(this.edges.material as THREE.LineBasicMaterial).color.set(dark ? '#5a5a60' : '#a0a0a8')
    this.draw()
  }

  setVisible(opacity: number) {
    this.el.style.opacity = String(opacity)
    this.el.style.visibility = opacity > 0.05 ? '' : 'hidden'
  }

  /** Follow the main camera: same orientation, looking at the cube from outside. */
  sync(q: THREE.Quaternion) {
    if (this.quat.equals(q)) return
    this.quat.copy(q)
    this.updateTabs()
    this.draw()
  }

  /** Show neighbour tabs only while looking straight at a face. */
  private updateTabs() {
    const toCamera = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat)
    const [, align] = nearestFace(toCamera)
    const aligned = align > 0.9995
    const dirs: Record<Side, THREE.Vector3> = {
      up: new THREE.Vector3(0, 1, 0),
      down: new THREE.Vector3(0, -1, 0),
      right: new THREE.Vector3(1, 0, 0),
      left: new THREE.Vector3(-1, 0, 0),
    }
    for (const side of Object.keys(dirs) as Side[]) {
      const tab = this.tabs[side]
      if (!aligned) {
        tab.style.display = 'none'
        continue
      }
      // The face lying in this screen direction is the one whose normal points that way.
      const [face] = nearestFace(dirs[side].applyQuaternion(this.quat))
      tab.dataset.face = face
      tab.textContent = face.toUpperCase()
      tab.title = `Look from ${face}`
      tab.style.background = FACE_COLOR[face]
      tab.style.display = 'flex'
    }
  }

  private draw() {
    if (Number.isNaN(this.quat.x)) return
    this.camera.quaternion.copy(this.quat)
    this.camera.position.set(0, 0, 3).applyQuaternion(this.quat)
    this.camera.updateMatrixWorld()
    this.mats.forEach((m, i) => m.color.set(i === this.hovered ? '#9db8ff' : '#ffffff'))
    this.renderer.render(this.scene, this.camera)
  }

  private faceAt(e: PointerEvent | MouseEvent): number {
    const r = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const hit = this.raycaster.intersectObject(this.mesh)[0]
    return hit?.face ? hit.face.materialIndex : -1
  }

  private onMove = (e: PointerEvent) => {
    const f = this.faceAt(e)
    if (f !== this.hovered) {
      this.hovered = f
      this.draw()
    }
  }

  private onLeave = () => {
    this.hovered = -1
    this.draw()
  }

  private onClick = (e: MouseEvent) => {
    const f = this.faceAt(e)
    if (f >= 0) this.onPick?.(FACES[f])
  }

  dispose() {
    this.canvas.removeEventListener('pointermove', this.onMove)
    this.canvas.removeEventListener('pointerleave', this.onLeave)
    this.canvas.removeEventListener('click', this.onClick)
    this.mats.forEach((m) => {
      m.map?.dispose()
      m.dispose()
    })
    this.mesh.geometry.dispose()
    this.edges.geometry.dispose()
    this.renderer.dispose()
    this.el.remove()
  }
}

function faceTexture(face: Face, dark: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = dark ? '#232327' : '#f4f4f5'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = FACE_COLOR[face]
  g.font = '700 27px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(face.toUpperCase(), 64, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  // The bottom face's texture comes out upside down after the X rotation.
  if (face === 'bottom') {
    t.center.set(0.5, 0.5)
    t.rotation = Math.PI
  }
  return t
}

/** Camera direction (spherical angles, Z-up) that looks straight at a face. */
export function faceAngles(face: Face): { theta: number; phi: number } {
  const E = 1e-4 // avoid the exact poles, where OrbitControls' up vector degenerates
  switch (face) {
    case 'right':
      return { theta: Math.PI / 2, phi: 0 }
    case 'left':
      return { theta: Math.PI / 2, phi: Math.PI }
    case 'back':
      return { theta: Math.PI / 2, phi: Math.PI / 2 }
    case 'front':
      return { theta: Math.PI / 2, phi: -Math.PI / 2 }
    case 'top':
      return { theta: E, phi: -Math.PI / 2 }
    case 'bottom':
      return { theta: Math.PI - E, phi: Math.PI / 2 }
  }
}
