// Orientation cube in the corner of the 3D view. It mirrors the main camera's
// rotation; clicking a face asks the scene to look straight at that face.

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

const SIZE = 104

export class ViewCube {
  readonly el: HTMLCanvasElement
  onPick?: (face: Face) => void
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1.1, 1.1, 1.1, -1.1, 0.1, 10)
  private mesh: THREE.Mesh
  private mats: THREE.MeshBasicMaterial[]
  private edges: THREE.LineSegments
  private hovered = -1
  private quat = new THREE.Quaternion()
  private raycaster = new THREE.Raycaster()

  constructor(parent: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(SIZE, SIZE)
    this.el = this.renderer.domElement
    this.el.className = 'absolute top-14 right-3 cursor-pointer transition-opacity duration-300'
    parent.appendChild(this.el)

    this.mats = FACES.map(() => new THREE.MeshBasicMaterial())
    const geo = new THREE.BoxGeometry(1.2, 1.2, 1.2)
    this.mesh = new THREE.Mesh(geo, this.mats)
    this.mesh.rotation.x = Math.PI / 2
    this.edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial())
    this.edges.rotation.x = Math.PI / 2
    this.scene.add(this.mesh, this.edges)
    this.setTheme(false)

    this.el.addEventListener('pointermove', this.onMove)
    this.el.addEventListener('pointerleave', this.onLeave)
    this.el.addEventListener('click', this.onClick)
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
    this.el.style.pointerEvents = opacity > 0.5 ? '' : 'none'
  }

  /** Follow the main camera: same orientation, looking at the cube from outside. */
  sync(q: THREE.Quaternion) {
    if (this.quat.equals(q)) return
    this.quat.copy(q)
    this.draw()
  }

  private draw() {
    this.camera.quaternion.copy(this.quat)
    this.camera.position.set(0, 0, 3).applyQuaternion(this.quat)
    this.camera.updateMatrixWorld()
    this.mats.forEach((m, i) => m.color.set(i === this.hovered ? '#9db8ff' : '#ffffff'))
    this.renderer.render(this.scene, this.camera)
  }

  private faceAt(e: PointerEvent | MouseEvent): number {
    const r = this.el.getBoundingClientRect()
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
    this.el.removeEventListener('pointermove', this.onMove)
    this.el.removeEventListener('pointerleave', this.onLeave)
    this.el.removeEventListener('click', this.onClick)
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
