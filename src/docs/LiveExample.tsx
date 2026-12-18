// An editable mini-sheet: the same lines-and-values model as the app's sidebar,
// evaluated with the real evaluator, plus a canvas thumbnail and a button that
// opens the sheet as a new document in the playground.

import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ValueView } from '@/components/ValueView'
import type { AngleMode } from '@/lang/builtins'
import { evaluateDocument, type LineResult } from '@/lang/evaluate'
import { spaceDim } from '@/lang/values'
import { makeLines, PALETTE } from '@/state/store'
import { cn } from '@/lib/utils'
import type { Example } from './examples'
import { Preview, type PreviewItem } from './Preview'

interface Row {
  id: string
  text: string
}

let counter = 0
const rowId = () => `x${counter++}`
const toRows = (lines: string[]): Row[] => lines.map((text) => ({ id: rowId(), text }))

// A fresh document gives line i the palette color i (see nextColor in the store),
// so the swatches here match what the playground will show.
const colorAt = (i: number) => PALETTE[i % PALETTE.length]

interface Range {
  min: number
  max: number
  step: number
}

/** Same default slider range as the app: ±10, ±100, … around the value. */
function defaultRange(v: number): Range {
  // Smallest power of ten ≥ |v| (at least 10): 10 → ±10, 10.5 → ±100.
  const mag = Math.abs(v) <= 10 ? 10 : 10 ** Math.ceil(Math.log10(Math.abs(v)))
  return { min: Math.min(-mag, v), max: Math.max(mag, v), step: mag > 100 ? 1 : 0.1 }
}

/** Open the sheet as a new playground document in another tab (never touches this page's storage). */
async function openInPlayground(texts: string[], names: (string | undefined)[], angle: AngleMode, basis: string[]) {
  // Open the tab synchronously (inside the click) so popup blockers allow it.
  const tab = window.open('', '_blank')
  const { encodeDoc } = await import('@/state/persist')
  const lines = makeLines(texts).map((l, i) => {
    const n = names[i]
    return n && basis.includes(n) ? { ...l, showBasis: true } : l
  })
  const hash = await encodeDoc({ lines, angle, view: 'auto', projection: 'persp', coords: 'z-up' })
  const url = new URL('/', location.href)
  url.hash = `s=${hash}`
  if (tab) {
    tab.opener = null
    tab.location.href = url.href
  } else window.open(url.href, '_blank', 'noopener')
}

export function LiveExample({
  example,
  className,
  previewClassName,
}: {
  example: Example
  /** Replaces the outer spacing. */
  className?: string
  /** Size of the picture column (default: up to 320px wide). */
  previewClassName?: string
}) {
  const [rows, setRows] = useState<Row[]>(() => toRows(example.lines))
  const [angle, setAngle] = useState<AngleMode>(example.angle ?? 'deg')
  // Focus request for the line created/left by Enter or Backspace, applied after the re-render.
  const pendingFocus = useRef<{ id: string; caret: 'start' | 'end' } | null>(null)
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const basis = useMemo(() => example.basis ?? [], [example.basis])

  const result = useMemo(() => evaluateDocument(rows, { angle }), [rows, angle])
  const lineResults = rows.map((r) => result.lines.get(r.id)!)

  // Drawable values, colored like the playground would color them.
  const { items, drawn } = useMemo(() => {
    const out: PreviewItem[] = []
    const ids = new Set<string>()
    rows.forEach((row, i) => {
      const r = result.lines.get(row.id)
      const v = r?.value
      if (!v || r.error || spaceDim(v) === 0) return
      const isBasis = v.kind === 'matrix' && !!r.name && basis.includes(r.name)
      if (v.kind === 'matrix' && !isBasis) return
      out.push({ name: r.name, color: colorAt(i), value: v, basis: isBasis })
      ids.add(row.id)
    })
    return { items: out, drawn: ids }
  }, [rows, result, basis])

  const focusRow = (id: string, caret: 'start' | 'end') => {
    const el = inputs.current.get(id)
    if (!el) return
    el.focus()
    const pos = caret === 'start' ? 0 : el.value.length
    el.setSelectionRange(pos, pos)
  }
  useEffect(() => {
    const f = pendingFocus.current
    if (!f) return
    pendingFocus.current = null
    focusRow(f.id, f.caret)
  })

  const edited = angle !== (example.angle ?? 'deg') || rows.length !== example.lines.length || rows.some((r, i) => r.text !== example.lines[i])

  const setText = (id: string, text: string) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, text } : r)))
  const insertAfter = (index: number) => {
    const row = { id: rowId(), text: '' }
    setRows((rs) => [...rs.slice(0, index + 1), row, ...rs.slice(index + 1)])
    pendingFocus.current = { id: row.id, caret: 'end' }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    const row = rows[index]
    if (e.key === 'Enter') {
      e.preventDefault()
      insertAfter(index)
    } else if (e.key === 'Backspace' && row.text === '' && rows.length > 1) {
      e.preventDefault()
      setRows((rs) => rs.filter((r) => r.id !== row.id))
      pendingFocus.current = { id: index > 0 ? rows[index - 1].id : rows[1].id, caret: index > 0 ? 'end' : 'start' }
    } else if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault()
      focusRow(rows[index - 1].id, 'end')
    } else if (e.key === 'ArrowDown' && index < rows.length - 1) {
      e.preventDefault()
      focusRow(rows[index + 1].id, 'end')
    }
  }

  return (
    <div className={cn('overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs', className ?? 'mt-4')}>
      <div className="flex flex-col sm:flex-row">
        <div className="min-w-0 flex-1 divide-y divide-border/60">
          {rows.map((row, i) => (
            <SheetRow
              key={row.id}
              row={row}
              result={lineResults[i]}
              color={drawn.has(row.id) ? colorAt(i) : undefined}
              inputRef={(el) => (el ? inputs.current.set(row.id, el) : inputs.current.delete(row.id))}
              onChange={(t) => setText(row.id, t)}
              onKeyDown={(e) => onKeyDown(e, i)}
            />
          ))}
        </div>
        {items.length ? (
          <div className={cn('shrink-0 border-t bg-background/60 sm:border-t-0 sm:border-l', previewClassName ?? 'sm:w-[44%] sm:max-w-[320px]')}>
            <Preview items={items} />
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 border-t bg-muted/40 px-2 py-1.5">
        <Button variant="ghost" size="xs" onClick={() => insertAfter(rows.length - 1)} className="text-muted-foreground">
          <Plus /> Line
        </Button>
        {example.angleToggle ? (
          <ToggleGroup variant="outline" size="sm" spacing={0} value={[angle]} onValueChange={(v: unknown[]) => v[0] && setAngle(v[0] as AngleMode)}>
            <ToggleGroupItem value="deg" aria-label="Degrees" className="h-6 px-2 text-xs">
              deg
            </ToggleGroupItem>
            <ToggleGroupItem value="rad" aria-label="Radians" className="h-6 px-2 text-xs">
              rad
            </ToggleGroupItem>
          </ToggleGroup>
        ) : null}
        {edited ? (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => {
              setRows(toRows(example.lines))
              setAngle(example.angle ?? 'deg')
            }}
          >
            <RotateCcw /> Reset
          </Button>
        ) : null}
        <span className="ml-auto" />
        <Button
          variant="outline"
          size="xs"
          onClick={() =>
            void openInPlayground(
              rows.map((r) => r.text),
              lineResults.map((r) => r?.name),
              angle,
              basis,
            )
          }
        >
          Open in playground <ExternalLink />
        </Button>
      </div>
    </div>
  )
}

interface RowProps {
  row: Row
  result?: LineResult
  color?: string
  inputRef: (el: HTMLInputElement | null) => void
  onChange: (text: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
}

function SheetRow({ row, result, color, inputRef, onChange, onKeyDown }: RowProps) {
  const value = result?.value
  const slider = result?.isSlider && value?.kind === 'scalar' && result.name ? { name: result.name, v: value.v } : null

  // Keep a slider's range stable while dragging; re-derive it only when the value leaves it
  // (state adjusted during render — React's pattern for derived state).
  const [range, setRange] = useState<Range | null>(null)
  let r = range
  if (slider && (!r || slider.v < r.min || slider.v > r.max)) {
    r = defaultRange(slider.v)
    setRange(r)
  }

  return (
    <div className="flex gap-2.5 px-3 py-2">
      <span
        className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', !color && 'bg-transparent')}
        style={color ? { background: color } : undefined}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <input
          ref={inputRef}
          value={row.text}
          spellCheck={false}
          autoComplete="off"
          placeholder="type an expression…"
          aria-label="Example line"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className={cn(
            'w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/50',
            result?.isNote && 'text-muted-foreground italic',
          )}
        />
        {result?.error ? (
          <div className="mt-0.5 text-xs text-destructive">{result.error}</div>
        ) : result?.fn ? (
          <div className="mt-0.5 font-mono text-xs text-muted-foreground">
            {`function · call it like ${result.name}(${result.fn.params.join(', ')})`}
          </div>
        ) : value && !slider ? (
          <div className="mt-0.5">
            <ValueView value={value} />
          </div>
        ) : null}
        {slider && r ? (
          <div className="mt-1.5 flex items-center gap-2">
            <span className="w-8 text-right font-mono text-[11px] text-muted-foreground">{r.min}</span>
            <Slider
              className="max-w-64 flex-1"
              min={r.min}
              max={r.max}
              step={r.step}
              value={slider.v}
              onValueChange={(v) => {
                const x = Array.isArray(v) ? v[0] : (v as number)
                onChange(`${slider.name} = ${Number(x.toFixed(r.step < 1 ? 1 : 0))}`)
              }}
            />
            <span className="w-8 font-mono text-[11px] text-muted-foreground">{r.max}</span>
          </div>
        ) : null}
      </div>
    </div>
  )
}
