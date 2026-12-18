import { useEffect, useRef } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Axis3d, Check, GripVertical, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { LineResult } from '@/lang/evaluate'
import { spaceDim } from '@/lang/values'
import { PALETTE, useStore, type Line } from '@/state/store'
import { cn } from '@/lib/utils'
import { SliderRow } from './SliderRow'
import { ValueView } from './ValueView'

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
    } else if (e.key === 'ArrowDown' && index < lines.length - 1) {
      e.preventDefault()
      focus(lines[index + 1].id)
    }
  }

  const value = result?.value
  const drawable = !!value && spaceDim(value) > 0
  const isMatrixWithBasis = value?.kind === 'matrix' && drawable
  const isNote = result?.isNote && line.text.trim() !== ''

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'group relative flex border-b border-border bg-background',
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
        ) : null}
      </div>

      <div className="min-w-0 flex-1 py-1.5 pr-2">
        <input
          ref={inputRef}
          value={line.text}
          spellCheck={false}
          autoComplete="off"
          placeholder={isLast ? 'type a definition, e.g. v = (1, 2, 3)' : ''}
          onChange={(e) => setText(line.id, e.target.value)}
          onKeyDown={onKeyDown}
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
        ) : value && !result?.isSlider ? (
          <div className="mt-0.5">
            <ValueView value={value} />
          </div>
        ) : null}
        {result?.isSlider && value?.kind === 'scalar' && result.name ? (
          <SliderRow line={line} name={result.name} value={value.v} />
        ) : null}
      </div>

      {/* Row actions */}
      <div className="absolute top-1.5 right-1 flex items-start gap-0.5 rounded-md bg-background/90 [&>*:not([data-keep])]:opacity-0 group-focus-within:[&>*]:opacity-100 group-hover:[&>*]:opacity-100">
        {isMatrixWithBasis ? (
          <Button
            data-keep={line.showBasis ? '' : undefined}
            variant={line.showBasis ? 'secondary' : 'ghost'}
            size="icon-xs"
            title="Show how this matrix transforms the basis vectors"
            onClick={() => patch(line.id, { showBasis: !line.showBasis, visible: true })}
          >
            <Axis3d />
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Line menu" />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => insertAfter(line.id)}>Insert line below</DropdownMenuItem>
            <DropdownMenuItem
              disabled={index === 0}
              onClick={() => useStore.getState().move(index, index - 1)}
            >
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isLast}
              onClick={() => useStore.getState().move(index, index + 1)}
            >
              Move down
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => remove(line.id)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon-xs" aria-label="Delete line" onClick={() => remove(line.id)}>
          <X />
        </Button>
      </div>
    </div>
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
        <PopoverContent align="start" className="w-auto p-2">
          <div className="grid grid-cols-4 gap-1.5">
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => patch(line.id, { color: c })}
                className={cn('size-6 rounded-full ring-offset-2 ring-offset-popover', c === line.color && 'ring-2 ring-ring')}
                style={{ background: c }}
              />
            ))}
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            Custom
            <input
              type="color"
              value={line.color}
              onChange={(e) => patch(line.id, { color: e.target.value })}
              className="h-6 w-10 cursor-pointer bg-transparent"
            />
          </label>
        </PopoverContent>
      </Popover>
    </div>
  )
}
