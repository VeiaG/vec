import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { restrictToVerticalAxis } from './dndModifiers'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { ChevronDown, CircleHelp, FolderPlus, Grid3x3, Link2, Moon, Plus, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { DocResult } from '@/lang/evaluate'
import { shareUrl } from '@/state/persist'
import { isPlainClick, navigate } from '@/state/router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { identityCells, serializeMatrix } from '@/lang/matrixText'
import { isGroup, visibleRows } from '@/state/groups'
import { uniqueName, useStore } from '@/state/store'
import { openMatrixEditor } from './MatrixEditor'
import { GraphMenu } from './GraphMenu'
import { GroupRow } from './GroupRow'
import { LineRow } from './LineRow'

export function Sidebar({ result }: { result: DocResult }) {
  const lines = useStore((s) => s.lines)
  const angle = useStore((s) => s.angle)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    useStore.getState().reorder(String(e.active.id), String(e.over.id))
  }
  // Rows as shown (collapsed groups hide their lines) and gutter numbers for definition lines.
  const rows = visibleRows(lines)
  const numbers = new Map(lines.filter((l) => !isGroup(l)).map((l, i) => [l.id, i + 1]))

  return (
    <aside className="flex h-full w-[400px] shrink-0 flex-col border-r border-border bg-background">
      <header className="flex items-center gap-1 border-b border-border px-3 py-2">
        <IconTip label="All graphs">
          <a
            href="/app"
            aria-label="All graphs"
            onClick={(e) => {
              if (!isPlainClick(e)) return
              e.preventDefault()
              navigate('/app')
            }}
            className="-ml-1 flex size-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-muted"
          >
            <img src="/favicon.svg" alt="" className="size-5" />
          </a>
        </IconTip>
        <GraphMenu />

        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[angle]}
          onValueChange={(v: unknown[]) => v[0] && useStore.getState().setAngle(v[0] as 'deg' | 'rad')}
        >
          <ToggleGroupItem value="deg" aria-label="Degrees" className="px-2 text-xs">
            deg
          </ToggleGroupItem>
          <ToggleGroupItem value="rad" aria-label="Radians" className="px-2 text-xs">
            rad
          </ToggleGroupItem>
        </ToggleGroup>

        <IconTip label="Documentation">
          <Button variant="ghost" size="icon-sm" aria-label="Documentation" render={<a href="/docs" target="_blank" rel="noopener" />} nativeButton={false}>
            <CircleHelp />
          </Button>
        </IconTip>
        <ThemeButton />
        <IconTip label="Copy share link">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copy share link"
            onClick={async () => {
              const url = await shareUrl()
              await navigator.clipboard.writeText(url)
              toast.success('Link copied to clipboard')
            }}
          >
            <Link2 />
          </Button>
        </IconTip>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <SortableContext items={rows.map((l) => l.id)} strategy={verticalListSortingStrategy}>
            {rows.map((l, i) =>
              isGroup(l) ? (
                <GroupRow key={l.id} line={l} result={result} />
              ) : (
                <LineRow
                  key={l.id}
                  line={l}
                  number={numbers.get(l.id) ?? 0}
                  member={!!l.group}
                  result={result.lines.get(l.id)}
                  isLast={i === rows.length - 1}
                />
              ),
            )}
          </SortableContext>
        </DndContext>
        <div className="flex items-center">
          <button
            type="button"
            title="Enter in a line adds one too"
            onClick={() => useStore.getState().insertAfter(null)}
            className="flex flex-1 items-center gap-2 px-3 py-2.5 text-left text-xs text-muted-foreground hover:bg-muted/50"
          >
            <Plus className="size-3.5" /> Add line
          </button>
          <AddMatrixMenu />
          <button
            type="button"
            title="Add a group to organize lines"
            onClick={() => useStore.getState().addGroup()}
            className="flex items-center gap-1.5 border-l px-3 py-2.5 text-xs text-muted-foreground hover:bg-muted/50"
          >
            <FolderPlus className="size-3.5" /> Group
          </button>
        </div>
      </div>
    </aside>
  )
}

function IconTip({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  return (
    <IconTip label={dark ? 'Light theme' : 'Dark theme'}>
      <Button variant="ghost" size="icon-sm" aria-label="Toggle theme" onClick={() => setTheme(dark ? 'light' : 'dark')}>
        {dark ? <Sun /> : <Moon />}
      </Button>
    </IconTip>
  )
}

const MATRIX_SIZES: [number, number][] = [
  [2, 2],
  [3, 3],
  [4, 4],
  [2, 3],
  [3, 2],
  [3, 4],
]

/** "Matrix ▾": add an identity-like matrix of a chosen size as a table, focused on its first cell. */
function AddMatrixMenu() {
  const add = (r: number, c: number) => {
    const s = useStore.getState()
    const text = serializeMatrix({ prefix: `${uniqueName(s.lines, 'M')} = `, cells: identityCells(r, c) })
    const last = s.lines.at(-1)
    // Reuse a trailing empty line instead of leaving it behind.
    let id: string
    if (last && last.text.trim() === '') {
      s.setText(last.id, text)
      id = last.id
    } else id = s.insertAfter(null, text)
    // Let the new row mount before asking it to open its editor.
    requestAnimationFrame(() => openMatrixEditor(id))
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex items-center gap-1.5 border-l px-3 py-2.5 text-xs text-muted-foreground hover:bg-muted/50"
          />
        }
      >
        <Grid3x3 className="size-3.5" /> Matrix
        <ChevronDown className="size-3 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Add matrix</DropdownMenuLabel>
          {MATRIX_SIZES.map(([r, c]) => (
            <DropdownMenuItem key={`${r}x${c}`} onClick={() => add(r, c)}>
              {r}×{c}
              <span className="ml-auto text-xs text-muted-foreground">{r === c ? 'identity' : ''}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
