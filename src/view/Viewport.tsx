import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { Crosshair } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatValue } from '@/lang/format'
import { useStore, type ViewMode } from '@/state/store'
import type { SceneItem } from './objects'
import { SceneController, type Mode } from './SceneController'

interface Props {
  items: SceneItem[]
  /** Mode the content suggests (used when the toggle is on Auto). */
  autoMode: Mode
}

export function Viewport({ items, autoMode }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const ctlRef = useRef<SceneController | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const view = useStore((s) => s.view)
  const { resolvedTheme } = useTheme()
  const mode: Mode = view === 'auto' ? autoMode : view

  useEffect(() => {
    const ctl = new SceneController(hostRef.current!)
    ctl.onHover = (id, x, y) => setHover(id ? { id, x, y } : null)
    ctlRef.current = ctl
    return () => {
      ctl.dispose()
      ctlRef.current = null
    }
  }, [])

  useEffect(() => ctlRef.current?.setItems(items), [items])
  useEffect(() => ctlRef.current?.setMode(mode), [mode])
  useEffect(() => ctlRef.current?.setTheme(resolvedTheme === 'dark'), [resolvedTheme])

  const hovered = hover ? items.find((i) => i.id === hover.id) : undefined

  return (
    <div className="relative min-w-0 flex-1 overflow-hidden bg-background">
      <div ref={hostRef} className="absolute inset-0" />

      <div className="absolute top-3 right-3 flex items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          className="bg-background/80 backdrop-blur"
          title="Reset view"
          onClick={() => ctlRef.current?.resetView()}
        >
          <Crosshair />
        </Button>
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          className="bg-background/80 backdrop-blur"
          value={[view]}
          onValueChange={(v: unknown[]) => v[0] && useStore.getState().setView(v[0] as ViewMode)}
        >
          <ToggleGroupItem value="auto" className="px-2.5 text-xs" title={`Auto (currently ${autoMode.toUpperCase()})`}>
            Auto
          </ToggleGroupItem>
          <ToggleGroupItem value="2d" className="px-2.5 text-xs">
            2D
          </ToggleGroupItem>
          <ToggleGroupItem value="3d" className="px-2.5 text-xs">
            3D
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 text-[11px] text-muted-foreground/70">
        {mode === '3d' ? 'drag: orbit · right-drag: pan · wheel: zoom' : 'drag: pan · wheel: zoom'}
      </div>

      {hover && hovered ? (
        <div
          className="pointer-events-none absolute z-10 max-w-sm rounded-md border border-border bg-popover px-2 py-1 font-mono text-xs text-popover-foreground shadow-md"
          style={{ left: hover.x + 14, top: hover.y + 14 }}
        >
          <span style={{ color: hovered.color }} className="font-semibold">
            {hovered.name ?? '·'}
          </span>{' '}
          = {formatValue(hovered.value)}
        </div>
      ) : null}
    </div>
  )
}
