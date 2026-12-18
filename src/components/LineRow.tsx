import { useEffect, useMemo, useRef, useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Axis3d, Check, GripVertical, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { LineResult } from '@/lang/evaluate'
import { matrixCells } from '@/lang/matrixText'
import { spaceDim } from '@/lang/values'
import { useStore, type Line } from '@/state/store'
import { cn } from '@/lib/utils'
import { ColorPicker } from './ColorPicker'
import { LineMenuItems } from './LineMenu'
import { focusMatrix, MatrixEditor } from './MatrixEditor'
import { SliderRow } from './SliderRow'
import { ValueView } from './ValueView'

/** Row buttons show on hover / while the row has focus; hidden ones take no clicks. */
const ROW_ACTION_HIDDEN =
  'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'

interface Props {
  line: Line
  index: number
  result?: LineResult
  isLast: boolean
}

export function LineRow({ line, index, result, isLast }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: line.id,
  })
  const inputRef = useRef<HTMLInputElement>(null)
  const focusId = useStore((s) => s.focusId)
  const focusCaret = useStore((s) => s.focusCaret)
  const { setText, insertAfter, remove, patch, focus } = useStore.getState()

  // A matrix literal gets a table editor; it stays up while being edited even if the text is mid-typo.
  const isLiteral = useMemo(() => matrixCells(line.text) !== null, [line.text])
  const [gridActive, setGridActive] = useState(false)
  const showGrid = isLiteral || gridActive

  // Grab focus when the store asks for it (after Enter / Backspace / arrows).
  useEffect(() => {
    if (focusId !== line.id || !inputRef.current) return
    const el = inputRef.current
    el.focus()
    const pos = focusCaret === 'start' ? 0 : el.value.length
    el.setSelectionRange(pos, pos)
    focus(null)
  }, [focusId, focusCaret, line.id, focus])

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const lines = useStore.getState().lines
    if (e.key === 'Enter') {
      e.preventDefault()
      insertAfter(line.id)
    } else if (e.key === 'Backspace' && line.text === '' && lines.length > 1) {
      e.preventDefault()
      remove(line.id)
    } else if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault()
      focus(lines[index - 1].id)
    } else if (e.key === 'ArrowDown' && showGrid) {
      e.preventDefault()
      focusMatrix(line.id)
    } else if (e.key === 'ArrowDown' && index < lines.length - 1) {
      e.preventDefault()
      focus(lines[index + 1].id)
    }
  }

  /** Arrow keys leaving the table: up to this line's text, down to the next line. */
  const exitGrid = (dir: 'up' | 'down') => {
    const lines = useStore.getState().lines
    if (dir === 'up') focus(line.id, 'end')
    else if (index < lines.length - 1) focus(lines[index + 1].id)
  }

  const value = result?.value
  const drawable = !!value && spaceDim(value) > 0
  const isMatrixWithBasis = value?.kind === 'matrix' && drawable
  const isNote = result?.isNote && line.text.trim() !== ''

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} />}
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
          <span className="group-hover:hidden">{index + 1}</span>
          <GripVertical className="hidden size-3.5 group-hover:block" />
        </div>

        {/* Color swatch doubles as the visibility checkbox; the color is picked from a popover. */}
        <div className="flex w-8 shrink-0 justify-center pt-2">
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
          <input
            ref={inputRef}
            value={line.text}
            spellCheck={false}
            autoComplete="off"
            placeholder={isLast ? 'type a definition, e.g. v = (1, 2, 3)' : ''}
            onChange={(e) => setText(line.id, e.target.value)}
            onKeyDown={onKeyDown}
            onContextMenuCapture={(e) => {
              // With text selected, keep the browser's own menu (copy / paste).
              const el = e.currentTarget
              if (el.selectionStart !== el.selectionEnd) e.stopPropagation()
            }}
            className={cn(
              'w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/50',
              isNote && 'text-muted-foreground italic',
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
          ) : value && !result?.isSlider && !showGrid ? (
            <div className="mt-0.5">
              <ValueView value={value} />
            </div>
          ) : null}
          {showGrid ? (
            <MatrixEditor
              lineId={line.id}
              text={line.text}
              values={value?.kind === 'matrix' ? value.m : undefined}
              onChange={(t) => setText(line.id, t)}
              onActiveChange={setGridActive}
              onExit={exitGrid}
            />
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

function Swatch({ line, onToggle }: { line: Line; onToggle: () => void }) {
  const patch = useStore.getState().patch
  return (
    <div className="flex flex-col items-center gap-0.5">
      {/* Visibility checkbox in the object's color. */}
      <button
        type="button"
        role="checkbox"
        aria-checked={line.visible}
        aria-label={line.visible ? 'Hide' : 'Show'}
        onClick={onToggle}
        className="flex size-[18px] items-center justify-center rounded-full border-2 transition-colors"
        style={{ borderColor: line.color, background: line.visible ? line.color : 'transparent' }}
      >
        {line.visible ? <Check className="size-3 text-white" strokeWidth={3} /> : null}
      </button>
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label="Change color"
              className="h-1.5 w-4 rounded-full opacity-0 transition-opacity group-hover:opacity-60 hover:opacity-100!"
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
