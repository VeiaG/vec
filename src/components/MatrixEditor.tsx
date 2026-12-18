import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Minus, Plus } from 'lucide-react'
import { fmt } from '@/lang/format'
import { isPlainNumber, matrixCells, serializeMatrix, type MatrixText } from '@/lang/matrixText'
import { cn } from '@/lib/utils'

/**
 * Table editor for a line whose value is a matrix literal. The line text stays
 * the source of truth: every cell edit rewrites it, and edits to the text show
 * up here. While a cell has focus the table keeps its own copy, so a half-typed
 * entry (`-`, empty) doesn't make the table vanish.
 */
export function MatrixEditor({
  lineId,
  text,
  values,
  onChange,
  onActiveChange,
  onExit,
}: {
  lineId: string
  text: string
  /** Computed entries, when the line evaluates — shown under cells that hold expressions. */
  values?: number[][]
  onChange: (text: string) => void
  onActiveChange: (active: boolean) => void
  /** Arrow up from the first row / down from the last row. */
  onExit?: (dir: 'up' | 'down') => void
}) {
  const [model, setModel] = useState<MatrixText | null>(() => matrixCells(text))
  const written = useRef(text)
  const box = useRef<HTMLDivElement>(null)

  // Text edited elsewhere (the line input, undo, another menu): re-read it.
  useEffect(() => {
    if (text === written.current) return
    written.current = text
    const m = matrixCells(text)
    if (m) setModel(m)
  }, [text])

  if (!model) return null
  const rows = model.cells.length
  const cols = model.cells[0].length

  const commit = (cells: string[][], fillEmpty = false) => {
    const next = { ...model, cells }
    setModel(next)
    const t = serializeMatrix(next, fillEmpty)
    written.current = t
    onChange(t)
  }
  const setCell = (i: number, j: number, v: string) => commit(model.cells.map((r, a) => r.map((c, b) => (a === i && b === j ? v : c))))
  const addRow = () => commit([...model.cells, Array(cols).fill('0')])
  const addCol = () => commit(model.cells.map((r) => [...r, '0']))
  const dropRow = () => rows > 1 && commit(model.cells.slice(0, -1))
  const dropCol = () => cols > 1 && commit(model.cells.map((r) => r.slice(0, -1)))

  const cellEl = (i: number, j: number) => box.current?.querySelector<HTMLInputElement>(`[data-cell="${i}:${j}"]`)
  const focusCell = (i: number, j: number) => {
    const el = cellEl(i, j)
    if (!el) return false
    el.focus()
    el.select()
    return true
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>, i: number, j: number) => {
    const el = e.currentTarget
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
    const go = (a: number, b: number) => {
      if (focusCell(a, b)) e.preventDefault()
    }
    switch (e.key) {
      case 'ArrowUp':
        if (i === 0 && onExit) {
          e.preventDefault()
          onExit('up')
          return
        }
        return go(i - 1, j)
      case 'ArrowDown':
        if (i === rows - 1 && onExit) {
          e.preventDefault()
          onExit('down')
          return
        }
        return go(i + 1, j)
      case 'ArrowLeft':
        if (atStart) go(i, j - 1)
        return
      case 'ArrowRight':
        if (atEnd) go(i, j + 1)
        return
      case 'Enter':
        // Down the column, then on to the top of the next one; past the last cell, leave the table.
        e.preventDefault()
        if (!focusCell(i + 1, j) && !focusCell(0, j + 1)) el.blur()
        return
      case 'Escape':
        el.blur()
    }
  }

  return (
    <div
      ref={box}
      className="group/matrix mt-1 flex items-start gap-1.5"
      onFocus={() => onActiveChange(true)}
      onBlur={(e) => {
        if (box.current?.contains(e.relatedTarget as Node)) return
        // Leaving the table: empty cells become 0 so the line evaluates again.
        if (model.cells.some((r) => r.some((c) => c.trim() === ''))) commit(model.cells, true)
        onActiveChange(false)
      }}
    >
      <div className="flex flex-col items-start gap-1">
        <div
          className="relative inline-grid gap-x-1 gap-y-1 px-2 py-1.5 before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:rounded-l-sm before:border before:border-r-0 before:border-muted-foreground/50 after:absolute after:inset-y-0 after:right-0 after:w-1.5 after:rounded-r-sm after:border after:border-l-0 after:border-muted-foreground/50"
          style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}
        >
          {model.cells.map((r, i) =>
            r.map((c, j) => {
              const v = values?.[i]?.[j]
              return (
                <div key={`${i}:${j}`} className="flex flex-col items-end">
                  <input
                    data-cell={`${i}:${j}`}
                    data-matrix={lineId}
                    value={c}
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={`Row ${i + 1}, column ${j + 1}`}
                    onChange={(e) => setCell(i, j, e.target.value)}
                    onKeyDown={(e) => onKey(e, i, j)}
                    onFocus={(e) => e.target.select()}
                    className={cn(
                      'field-sizing-content h-6 min-w-[3ch] max-w-[16ch] rounded-[5px] bg-muted/40 px-1.5 text-right font-mono text-xs tabular-nums outline-none',
                      'hover:bg-muted focus:bg-background focus:ring-1 focus:ring-ring',
                      c.trim() === '' && 'ring-1 ring-destructive/60',
                    )}
                  />
                  {v !== undefined && !isPlainNumber(c) ? (
                    <span className="pr-1.5 font-mono text-[10px] text-muted-foreground tabular-nums">= {fmt(v)}</span>
                  ) : null}
                </div>
              )
            }),
          )}
        </div>
        {/* Row controls under the table. */}
        <div className="flex items-center gap-0.5 pl-1 opacity-0 transition-opacity group-focus-within/matrix:opacity-100 group-hover/matrix:opacity-100">
          <SizeButton label="Add row" onClick={addRow} icon={<Plus />} />
          <SizeButton label="Remove last row" onClick={dropRow} icon={<Minus />} disabled={rows <= 1} />
          <span className="ml-1 text-[10px] text-muted-foreground">row</span>
        </div>
      </div>
      {/* Column controls to the right. */}
      <div className="flex flex-col items-center gap-0.5 pt-1.5 opacity-0 transition-opacity group-focus-within/matrix:opacity-100 group-hover/matrix:opacity-100">
        <SizeButton label="Add column" onClick={addCol} icon={<Plus />} />
        <SizeButton label="Remove last column" onClick={dropCol} icon={<Minus />} disabled={cols <= 1} />
        <span className="text-[10px] text-muted-foreground">col</span>
      </div>
      <span className="pt-2 text-[11px] text-muted-foreground/70">
        {rows}×{cols}
      </span>
    </div>
  )
}

function SizeButton({ label, onClick, icon, disabled }: { label: string; onClick: () => void; icon: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      // Keep focus in the cell being edited.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="grid size-4 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 [&_svg]:size-3"
    >
      {icon}
    </button>
  )
}

/** Focus the first cell of a line's table once it has rendered. */
export function focusMatrix(lineId: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(`[data-matrix="${lineId}"][data-cell="0:0"]`)
      el?.focus()
      el?.select()
    }),
  )
}
