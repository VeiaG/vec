import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Slider } from '@/components/ui/slider'
import { Button } from '@/components/ui/button'
import { useStore, type Line, type SliderSettings } from '@/state/store'

/** Sensible default range for a fresh slider: [-10, 10], widened to include the value. */
export function defaultSlider(v: number): SliderSettings {
  // Smallest power of ten ≥ |v| (at least 10): 10 → ±10, 10.5 → ±100.
  const mag = Math.abs(v) <= 10 ? 10 : 10 ** Math.ceil(Math.log10(Math.abs(v)))
  return { min: Math.min(-mag, v), max: Math.max(mag, v), step: mag > 100 ? 1 : 0.1 }
}

const decimals = (step: number) => {
  const s = String(step)
  return s.includes('.') ? s.split('.')[1].length : 0
}

/** Write `name = value` back into the line, rounded to the slider's step. */
function setValue(line: Line, name: string, v: number, step: number) {
  const r = Number(v.toFixed(Math.min(10, decimals(step))))
  useStore.getState().setText(line.id, `${name} = ${Object.is(r, -0) ? 0 : r}`)
}

export function SliderRow({ line, name, value }: { line: Line; name: string; value: number }) {
  const settings = line.slider ?? defaultSlider(value)
  const [playing, setPlaying] = useState(false)
  const live = useRef({ value, settings })
  live.current = { value, settings }

  // Ping-pong animation across [min, max] in about 4 seconds.
  useEffect(() => {
    if (!playing) return
    let dir = 1
    let last = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const { value: v, settings: s } = live.current
      const span = s.max - s.min
      let next = v + (dir * span * (now - last)) / 4000
      last = now
      if (next >= s.max) {
        next = s.max
        dir = -1
      } else if (next <= s.min) {
        next = s.min
        dir = 1
      }
      setValue(line, name, next, Math.min(s.step, span / 400))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, line, name])

  const update = (p: Partial<SliderSettings>) => useStore.getState().patch(line.id, { slider: { ...settings, ...p } })
  // The default range follows the value, so pin it once the user starts moving the slider —
  // otherwise the bounds would jump while dragging.
  const pin = () => {
    if (!line.slider) update({})
  }

  return (
    <div className="flex items-center gap-1.5 pt-1">
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => {
          pin()
          setPlaying((p) => !p)
        }}
      >
        {playing ? <Pause /> : <Play />}
      </Button>
      <BoundInput value={settings.min} onCommit={(min) => min < settings.max && update({ min })} />
      <Slider
        className="flex-1"
        min={settings.min}
        max={settings.max}
        step={settings.step}
        value={Math.min(settings.max, Math.max(settings.min, value))}
        onValueChange={(v) => {
          pin()
          setValue(line, name, Array.isArray(v) ? v[0] : (v as number), settings.step)
        }}
      />
      <BoundInput value={settings.max} onCommit={(max) => max > settings.min && update({ max })} />
      <span className="text-[10px] text-muted-foreground">step</span>
      <BoundInput value={settings.step} onCommit={(step) => step > 0 && update({ step })} />
    </div>
  )
}

/** Small numeric field that commits on Enter / blur. */
function BoundInput({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const v = Number(text)
    if (text.trim() !== '' && Number.isFinite(v)) onCommit(v)
    else setText(String(value))
  }
  return (
    <input
      className="w-10 rounded-sm bg-transparent px-1 text-center font-mono text-[11px] text-muted-foreground outline-none hover:bg-muted focus:bg-muted focus:text-foreground"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setText(String(value))
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}
