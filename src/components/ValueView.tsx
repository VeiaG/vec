import { fmt, fmtVec } from '@/lang/format'
import type { Value } from '@/lang/values'
import { formatValue } from '@/lang/format'

/** Computed value shown under a line: numbers, vectors, or a matrix grid. */
export function ValueView({ value }: { value: Value }) {
  if (value.kind === 'matrix') return <MatrixView m={value.m} />
  const label = (() => {
    switch (value.kind) {
      case 'scalar':
        return fmt(value.v)
      case 'vector':
        return `${value.dir ? 'dir ' : ''}${fmtVec(value.c)}    length ${fmt(Math.hypot(...value.c))}`
      case 'point':
        return `point ${fmtVec(value.c)}`
      case 'arrow':
        return `${fmtVec(value.v)} from ${fmtVec(value.from)}`
      case 'plane':
        return `${value.n.length === 2 ? 'line' : 'plane'}: ${formatValue(value)}`
      case 'segment':
        return `${fmtVec(value.a)} → ${fmtVec(value.b)}`
      case 'none':
        return `no value — ${value.reason}`
      case 'text':
        return `“${value.s}”`
      case 'label':
        return `“${value.s}” at ${fmtVec(value.at)}`
    }
  })()
  return (
    <span className="font-mono text-xs whitespace-pre-wrap text-muted-foreground">
      {value.kind === 'scalar' ? '= ' : ''}
      {label}
    </span>
  )
}

function MatrixView({ m }: { m: number[][] }) {
  const cols = m[0].length
  return (
    <div className="flex items-center gap-2">
      <div
        className="relative inline-grid gap-x-3 gap-y-0.5 px-2 py-1 font-mono text-xs text-muted-foreground before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:rounded-l-sm before:border before:border-r-0 before:border-muted-foreground/50 after:absolute after:inset-y-0 after:right-0 after:w-1.5 after:rounded-r-sm after:border after:border-l-0 after:border-muted-foreground/50"
        style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}
      >
        {m.flat().map((x, i) => (
          <span key={i} className="text-right tabular-nums">
            {fmt(x)}
          </span>
        ))}
      </div>
      <span className="text-[11px] text-muted-foreground/70">
        {m.length}×{cols}
      </span>
    </div>
  )
}
