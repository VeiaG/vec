// HTML label overlay. Labels are re-laid out every frame from a pool of divs,
// which works identically for the perspective and orthographic cameras.

export interface LabelOpts {
  color?: string
  className?: string
  /** Anchor: 'left' places the text to the right of (x, y); 'center' centers it. */
  align?: 'left' | 'center' | 'right'
  /** Keep line breaks (`\n`) in the text. */
  multiline?: boolean
}

export class LabelLayer {
  readonly el: HTMLDivElement
  private pool: HTMLDivElement[] = []
  private used = 0

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'pointer-events-none absolute inset-0 overflow-hidden select-none'
    parent.appendChild(this.el)
  }

  begin() {
    this.used = 0
  }

  add(text: string, x: number, y: number, opts: LabelOpts = {}) {
    let d = this.pool[this.used]
    if (!d) {
      d = document.createElement('div')
      d.style.position = 'absolute'
      d.style.left = '0'
      d.style.top = '0'
      d.style.whiteSpace = 'nowrap'
      this.el.appendChild(d)
      this.pool.push(d)
    }
    this.used++
    if (d.textContent !== text) d.textContent = text
    const cls = opts.className ?? 'vp-label'
    if (d.className !== cls) d.className = cls
    d.style.color = opts.color ?? ''
    d.style.whiteSpace = opts.multiline ? 'pre' : 'nowrap'
    // Several lines line up on the side the text is anchored to.
    d.style.textAlign = opts.multiline ? (opts.align ?? 'left') : ''
    const shift = opts.align === 'center' ? '-50%' : opts.align === 'right' ? '-100%' : '0'
    d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${shift}, -50%)`
    d.style.display = ''
  }

  end() {
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].style.display = 'none'
  }

  dispose() {
    this.el.remove()
  }
}
