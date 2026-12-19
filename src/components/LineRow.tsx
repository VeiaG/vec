import { useEffect, useMemo, useRef, useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Axis3d, Check, GripVertical, Grid3x3, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { LineResult } from '@/lang/evaluate'
import { matrixCells } from '@/lang/matrixText'
import { spaceDim } from '@/lang/values'
import { visibleRows } from '@/state/groups'
import { useStore, type Line } from '@/state/store'
import { cn } from '@/lib/utils'
import { ColorPicker } from './ColorPicker'
import { LineMenuItems } from './LineMenu'
import { MatrixEditor, onOpenMatrixEditor } from './MatrixEditor'
import { AutoTextarea } from './AutoTextarea'
import { SliderRow } from './SliderRow'
import { ValueView } from './ValueView'

/** Row buttons show on hover / while the row has focus; hidden ones take no clicks. */
const ROW_ACTION_HIDDEN =
  'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'

interface Props {
  line: Line
  /** Shown in the gutter: position among definition lines (group headers don't count). */
  number: number
  /** Inside a group: indented under its header. */
  member?: boolean
  result?: LineResult
  isLast: boolean
}

export function LineRow({ line, number, member, result, isLast }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: line.id,
  })
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const focusId = useStore((s) => s.focusId)
  const focusCaret = useStore((s) => s.focusCaret)
  const { setText, insertAfter, remove, patch, focus } = useStore.getState()

  // A matrix literal can be edited as a table in a popover beside the sidebar. While it is open
  // it stays up even if the text is mid-typo.
  const isLiteral = useMemo(() => matrixCells(line.text) !== null, [line.text])
  const [tableOpen, setTableOpen] = useState(false)
  const isTable = isLiteral || tableOpen
  const rowRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => onOpenMatrixEditor(line.id, () => setTableOpen(true)), [line.id])

  // Grab focus when the store asks for it (after Enter / Backspace / arrows).
  useEffect(() => {
    if (focusId !== line.id || !inputRef.current) return
    const el = inputRef.current
    el.focus()
    const pos = focusCaret === 'start' ? 0 : el.value.length
    el.setSelectionRange(pos, pos)
    focus(null)
  }, [focusId, focusCaret, line.id, focus])

  // A note is prose: it wraps over as many rows as it needs (still one line of the sheet).
  const isNoteText = line.text.trimStart().startsWith('//')

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const all = useStore.getState().lines
    // Arrow keys walk the rows as shown (collapsed groups skipped).
    const lines = visibleRows(all)
    const index = lines.findIndex((l) => l.id === line.id)
    if (e.key === 'Enter') {
      e.preventDefault()
      insertAfter(line.id)
    } else if (e.key === 'Backspace' && line.text === '' && all.length > 1) {
      e.preventDefault()
      remove(line.id)
    } else if (e.key === 'ArrowUp' && index > 0 && !caretMovesWithin(e.currentTarget, -1)) {
      e.preventDefault()
      focus(lines[index - 1].id)
    } else if (e.key === 'ArrowDown' && index < lines.length - 1 && !caretMovesWithin(e.currentTarget, 1)) {
      e.preventDefault()
      focus(lines[index + 1].id)
    }
  }


  const value = result?.value
  const drawable = !!value && spaceDim(value) > 0
  const isMatrixWithBasis = value?.kind === 'matrix' && drawable

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            ref={(el) => {
              setNodeRef(el)
              rowRef.current = el
            }}
            style={{ transform: CSS.Translate.toString(transform), transition }}
          />
        }
        className={cn(
          'group relative flex border-b border-border bg-background select-text data-popup-open:bg-muted/40',
          isDragging && 'z-10 opacity-80 shadow-lg',
        )}
      >
        {/* Gutter: index + drag handle */}
        <div
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className="flex w-7 shrink-0 cursor-grab touch-none flex-col items-center bg-muted/40 pt-2.5 text-[10px] text-muted-foreground select-none active:cursor-grabbing"
          title="Drag to reorder"
        >
          <span className="group-hover:hidden">{number}</span>
          <GripVertical className="hidden size-3.5 group-hover:block" />
        </div>

        {/* Color swatch doubles as the visibility checkbox; the color is picked from a popover. */}
        <div className={cn('flex w-8 shrink-0 justify-center pt-2', member && 'ml-3 border-l-2 border-border')}>
          {drawable ? (
            <Swatch line={line} onToggle={() => patch(line.id, { visible: !line.visible })} />
          ) : result?.fn ? (
            <span className="mt-px font-serif text-sm text-muted-foreground italic" title="Function definition">
              ƒ
            </span>
          ) : null}
        </div>

        {/* Right padding keeps the text clear of the row actions (one or two buttons). */}
        <div className={cn('min-w-0 flex-1 py-1.5', isMatrixWithBasis ? 'pr-14' : 'pr-8')}>
          <AutoTextarea
            ref={inputRef}
            value={line.text}
            wrap={isNoteText ? 'soft' : 'off'}
            spellCheck={false}
            autoComplete="off"
            placeholder={isLast ? 'type a definition, e.g. v = (1, 2, 3)' : ''}
            // One sheet line: pasted line breaks become spaces.
            onChange={(e) => setText(line.id, e.target.value.replace(/\r?\n/g, ' '))}
            onKeyDown={onKeyDown}
            onContextMenuCapture={(e) => {
              // With text selected, keep the browser's own menu (copy / paste).
              const el = e.currentTarget
              if (el.selectionStart !== el.selectionEnd) e.stopPropagation()
            }}
            className={cn(
              'w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/50',
              isNoteText && 'font-sans text-[13px] leading-snug text-muted-foreground',
            )}
          />
          {result?.error ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-destructive">
              <span>{result.error}</span>
              {result.missing?.map((m) => (
                <Button
                  key={m}
                  variant="outline"
                  size="xs"
                  className="h-5 px-1.5 text-[11px]"
                  onClick={() => insertAfter(line.id, `${m} = 1`)}
                >
                  <Plus /> slider {m}
                </Button>
              ))}
            </div>
          ) : result?.fn ? (
            <div className="mt-0.5 font-mono text-xs text-muted-foreground">
              {`function · call it like ${result.name}(${result.fn.params.join(', ')})`}
            </div>
          ) : value && !result?.isSlider && !isTable ? (
            <div className="mt-0.5 overflow-x-auto">
              <ValueView value={value} />
            </div>
          ) : null}
          {isTable ? (
            <Popover open={tableOpen} onOpenChange={setTableOpen}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    title="Edit as a table"
                    className="group/preview mt-0.5 flex max-w-full items-center gap-2 overflow-x-auto rounded-md py-0.5 pr-1 text-left hover:bg-muted/60 data-popup-open:bg-muted/60"
                  />
                }
              >
                {value?.kind === 'matrix' ? <ValueView value={value} /> : null}
                <span
                  className={cn(
                    'flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground',
                    // Without a value to preview (e.g. an error), the button is all there is: keep it visible.
                    value?.kind === 'matrix' && 'opacity-0 group-hover/preview:opacity-100 group-data-popup-open/preview:opacity-100',
                  )}
                >
                  <Grid3x3 className="size-3" /> {value?.kind === 'matrix' ? 'Edit' : 'Edit as table'}
                </span>
              </PopoverTrigger>
              <PopoverContent
                anchor={rowRef}
                side="right"
                align="start"
                sideOffset={12}
                className="w-auto max-w-[min(80vw,64rem)] gap-2 overflow-x-auto p-3"
              >
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="font-mono font-medium">{result?.name ?? 'matrix'}</span>
                  {result?.error ? <span className="text-destructive">{result.error}</span> : null}
                </div>
                <MatrixEditor
                  lineId={line.id}
                  text={line.text}
                  values={value?.kind === 'matrix' ? value.m : undefined}
                  onChange={(t) => setText(line.id, t)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Tab / Enter / arrows move between cells · cells can hold expressions · Esc closes
                </p>
              </PopoverContent>
            </Popover>
          ) : null}
          {result?.isSlider && value?.kind === 'scalar' && result.name ? (
            <SliderRow line={line} name={result.name} value={value.v} />
          ) : null}
        </div>

        {/* Row actions */}
        {/* Hidden buttons don't take clicks: only what you can see can delete. */}
        <div className="absolute top-1.5 right-1 flex items-start gap-0.5">
          {isMatrixWithBasis ? (
            <Button
              variant={line.showBasis ? 'secondary' : 'ghost'}
              className={line.showBasis ? undefined : ROW_ACTION_HIDDEN}
              size="icon-xs"
              title="Show how this matrix transforms the basis vectors"
              onClick={() => patch(line.id, { showBasis: !line.showBasis, visible: true })}
            >
              <Axis3d />
            </Button>
          ) : null}
          <Button variant="ghost" size="icon-xs" aria-label="Delete line" className={ROW_ACTION_HIDDEN} onClick={() => remove(line.id)}>
            <X />
          </Button>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <LineMenuItems id={line.id} result={result} />
      </ContextMenuContent>
    </ContextMenu>
  )
}

/**
 * In a wrapped note, ArrowUp / ArrowDown first move the caret through the note's own rows
 * (ending at its start / end); only from there do they go to the neighbouring line.
 */
function caretMovesWithin(el: HTMLTextAreaElement, dir: -1 | 1): boolean {
  const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 20
  if (el.scrollHeight < lineHeight * 1.5) return false
  return dir < 0 ? el.selectionStart > 0 : el.selectionEnd < el.value.length
}

/** Is a #rrggbb color light enough that white on it would be hard to read? */
function isLight(color: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(color)
  if (!m) return false
  const n = parseInt(m[1], 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255]
  return 0.299 * r + 0.587 * g + 0.114 * b > 186
}

function Swatch({ line, onToggle }: { line: Line; onToggle: () => void }) {
  const patch = useStore.getState().patch
  return (
    <div className="flex flex-col items-center gap-1">
      {/* Visibility checkbox in the object's color. */}
      <button
        type="button"
        role="checkbox"
        aria-checked={line.visible}
        aria-label={line.visible ? 'Hide' : 'Show'}
        onClick={onToggle}
        // A faint outer ring keeps very light/dark colors visible on either theme.
        className="flex size-[18px] items-center justify-center rounded-full border-2 ring-1 ring-foreground/20 transition-colors"
        style={{ borderColor: line.color, background: line.visible ? line.color : 'transparent' }}
      >
        {line.visible ? (
          <Check className={cn('size-3', isLight(line.color) ? 'text-black' : 'text-white')} strokeWidth={3} />
        ) : null}
      </button>
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label="Change color"
              className="h-2.5 w-[18px] rounded-full opacity-0 ring-1 ring-foreground/20 transition-opacity group-hover:opacity-60 hover:opacity-100!"
              style={{ background: line.color }}
            />
          }
        />
        <PopoverContent align="start" className="w-auto p-3">
          <ColorPicker value={line.color} onChange={(c) => patch(line.id, { color: c })} />
        </PopoverContent>
      </Popover>
    </div>
  )
}
