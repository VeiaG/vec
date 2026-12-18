import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { Crosshair, Dot, MoveUpRight, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { LineMenuItems } from '@/components/LineMenu'
import type { DocResult } from '@/lang/evaluate'
import { formatValue } from '@/lang/format'
import { uniqueName, useStore, type Projection, type ViewMode } from '@/state/store'
import type { SceneItem } from './objects'
import { SceneController, type Mode } from './SceneController'
import type { Face } from './viewCube'

interface Props {
  items: SceneItem[]
  result: DocResult
  /** Mode the content suggests (used when the toggle is on Auto). */
  autoMode: Mode
}

/** What was under the cursor when the context menu opened. */
interface MenuTarget {
  id: string | null
  world: number[] | null
}

const FACES: [Face, string][] = [
  ['top', 'Top (XY)'],
  ['front', 'Front (XZ)'],
  ['right', 'Right (YZ)'],
  ['bottom', 'Bottom'],
  ['back', 'Back'],
  ['left', 'Left'],
]

export function Viewport({ items, result, autoMode }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const ctlRef = useRef<SceneController | null>(null)
  const rightDown = useRef<{ x: number; y: number } | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<MenuTarget>({ id: null, world: null })
  const view = useStore((s) => s.view)
  const projection = useStore((s) => s.projection)
  const { resolvedTheme } = useTheme()
  const mode: Mode = view === 'auto' ? autoMode : view

  useEffect(() => {
    const ctl = new SceneController(hostRef.current!)
    ctl.onHover = (id, x, y) => setHover(id ? { id, x, y } : null)
    ctl.onProjectionChange = (p) => useStore.getState().setProjection(p)
    ctl.setProjection(useStore.getState().projection, false)
    ctlRef.current = ctl
    return () => {
      ctl.dispose()
      ctlRef.current = null
    }
  }, [])

  useEffect(() => ctlRef.current?.setItems(items), [items])
  useEffect(() => ctlRef.current?.setMode(mode), [mode])
  useEffect(() => ctlRef.current?.setProjection(projection), [projection])
  useEffect(() => ctlRef.current?.setTheme(resolvedTheme === 'dark'), [resolvedTheme])

  const hovered = hover ? items.find((i) => i.id === hover.id) : undefined

  // A right-drag pans the camera; only a right *click* opens the menu.
  const onContextMenuCapture = (e: React.MouseEvent) => {
    const d = rightDown.current
    rightDown.current = null
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) {
      e.stopPropagation()
      e.preventDefault()
      return
    }
    const ctl = ctlRef.current
    const r = hostRef.current!.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    setMenu({ id: ctl?.pick(x, y) ?? null, world: ctl?.worldAt(x, y) ?? null })
    setHover(null)
  }

  const addAt = (kind: 'point' | 'vector') => {
    const w = menu.world
    if (!w) return
    const s = useStore.getState()
    const name = uniqueName(s.lines, kind === 'point' ? 'P' : 'v')
    const coords = w.join(', ')
    s.insertAfter(null, kind === 'point' ? `${name} = point(${coords})` : `${name} = (${coords})`)
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div />}
        className="relative min-w-0 flex-1 overflow-hidden bg-background"
        onPointerDownCapture={(e) => {
          if (e.button === 2) rightDown.current = { x: e.clientX, y: e.clientY }
        }}
        onContextMenuCapture={onContextMenuCapture}
      >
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
          {mode === '3d' ? (
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              className="bg-background/80 backdrop-blur"
              value={[projection]}
              onValueChange={(v: unknown[]) => v[0] && useStore.getState().setProjection(v[0] as Projection)}
            >
              <ToggleGroupItem value="persp" className="px-2.5 text-xs" title="Perspective projection">
                Persp
              </ToggleGroupItem>
              <ToggleGroupItem value="ortho" className="px-2.5 text-xs" title="Orthographic projection">
                Ortho
              </ToggleGroupItem>
            </ToggleGroup>
          ) : null}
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
          {mode === '3d'
            ? 'drag: orbit · right-drag: pan · wheel: zoom · right-click: menu · cube: snap to a side'
            : 'drag: pan · wheel: zoom · right-click: menu'}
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
      </ContextMenuTrigger>

      <ContextMenuContent className="w-56">
        {menu.id ? (
          <LineMenuItems id={menu.id} result={result.lines.get(menu.id)} fromViewport />
        ) : (
          <>
            {menu.world ? (
              <ContextMenuGroup>
                <ContextMenuLabel className="font-mono">({menu.world.join(', ')})</ContextMenuLabel>
                <ContextMenuItem onClick={() => addAt('point')}>
                  <Dot /> Add point here
                </ContextMenuItem>
                <ContextMenuItem onClick={() => addAt('vector')}>
                  <MoveUpRight /> Add vector to here
                </ContextMenuItem>
              </ContextMenuGroup>
            ) : null}
            <ContextMenuSeparator />
            {mode === '3d' ? (
              <>
                <ContextMenuSub>
                  <ContextMenuSubTrigger>Look from</ContextMenuSubTrigger>
                  <ContextMenuSubContent>
                    {FACES.map(([f, label]) => (
                      <ContextMenuItem key={f} onClick={() => ctlRef.current?.snapTo(f)}>
                        {label}
                      </ContextMenuItem>
                    ))}
                  </ContextMenuSubContent>
                </ContextMenuSub>
                <ContextMenuGroup>
                  <ContextMenuLabel>Projection</ContextMenuLabel>
                  <ContextMenuRadioGroup
                    value={projection}
                    onValueChange={(v) => useStore.getState().setProjection(v as Projection)}
                  >
                    <ContextMenuRadioItem value="persp">Perspective</ContextMenuRadioItem>
                    <ContextMenuRadioItem value="ortho">Orthographic</ContextMenuRadioItem>
                  </ContextMenuRadioGroup>
                </ContextMenuGroup>
                <ContextMenuSeparator />
              </>
            ) : null}
            <ContextMenuGroup>
              <ContextMenuLabel>Space</ContextMenuLabel>
              <ContextMenuRadioGroup value={view} onValueChange={(v) => useStore.getState().setView(v as ViewMode)}>
                <ContextMenuRadioItem value="auto">Auto ({autoMode.toUpperCase()})</ContextMenuRadioItem>
                <ContextMenuRadioItem value="2d">2D</ContextMenuRadioItem>
                <ContextMenuRadioItem value="3d">3D</ContextMenuRadioItem>
              </ContextMenuRadioGroup>
            </ContextMenuGroup>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => ctlRef.current?.resetView()}>
              <RotateCcw /> Reset view
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
