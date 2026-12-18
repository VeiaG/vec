import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { restrictToVerticalAxis } from './dndModifiers'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CircleHelp, Link2, Moon, Plus, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { DocResult } from '@/lang/evaluate'
import { BUILTINS } from '@/lang/builtins'
import { shareUrl } from '@/state/persist'
import { useStore } from '@/state/store'
import { GraphMenu } from './GraphMenu'
import { LineRow } from './LineRow'

export function Sidebar({ result }: { result: DocResult }) {
  const lines = useStore((s) => s.lines)
  const angle = useStore((s) => s.angle)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const from = lines.findIndex((l) => l.id === e.active.id)
    const to = lines.findIndex((l) => l.id === e.over!.id)
    useStore.getState().move(from, to)
  }

  return (
    <aside className="flex h-full w-[400px] shrink-0 flex-col border-r border-border bg-background">
      <header className="flex items-center gap-1 border-b border-border px-3 py-2">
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

        <HelpPopover />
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
          <SortableContext items={lines.map((l) => l.id)} strategy={verticalListSortingStrategy}>
            {lines.map((l, i) => (
              <LineRow key={l.id} line={l} index={i} result={result.lines.get(l.id)} isLast={i === lines.length - 1} />
            ))}
          </SortableContext>
        </DndContext>
        <button
          type="button"
          onClick={() => useStore.getState().insertAfter(null)}
          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs text-muted-foreground hover:bg-muted/50"
        >
          <Plus className="size-3.5" /> Add line <span className="ml-auto opacity-60">Enter in a line adds one too</span>
        </button>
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

function HelpPopover() {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Help" />}>
        <CircleHelp />
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-96 overflow-y-auto p-3 text-xs">
        <p className="mb-2 text-muted-foreground">
          Each line is <code className="font-mono">name = expression</code> or a bare expression. Lines can refer to each other in any
          order. <code className="font-mono">a = 1.5</code> becomes a slider. Operators: <code className="font-mono">+ − * / ^</code>,{' '}
          <code className="font-mono">v.x</code>, tuples <code className="font-mono">(1, 2, 3)</code>, matrices{' '}
          <code className="font-mono">[[1, 0], [0, 1]]</code>, constants <code className="font-mono">pi</code>,{' '}
          <code className="font-mono">e</code>. Lines starting with <code className="font-mono">//</code> are notes.
        </p>
        <a href="/docs.html" target="_blank" className="mb-3 inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2">
          Full documentation with live examples ↗
        </a>
        <dl className="space-y-1.5">
          {Object.values(BUILTINS).map((b) => (
            <div key={b.sig}>
              <dt className="font-mono">{b.sig}</dt>
              <dd className="text-muted-foreground">{b.doc}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  )
}
