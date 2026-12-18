import { useMemo } from 'react'
import { Sidebar } from '@/components/Sidebar'
import { useEvaluation } from '@/hooks/useEvaluation'
import { spaceDim } from '@/lang/values'
import { drawnIds } from '@/state/groups'
import { useStore } from '@/state/store'
import type { SceneItem } from '@/view/objects'
import { Viewport } from '@/view/Viewport'

export default function App() {
  const result = useEvaluation()
  const lines = useStore((s) => s.lines)

  // Visible, drawable values → scene items; plus the 2D/3D guess for Auto mode.
  const { items, autoMode } = useMemo(() => {
    const items: SceneItem[] = []
    let has3d = false
    const drawn = drawnIds(lines) // own checkbox and the group's
    for (const l of lines) {
      const r = result.lines.get(l.id)
      const v = r?.value
      if (!v || !drawn.has(l.id) || r.error) continue
      const dim = spaceDim(v)
      if (dim === 0) continue
      if (v.kind === 'matrix' && !l.showBasis) continue
      if (dim === 3) has3d = true
      items.push({ id: l.id, name: r.name, color: l.color, value: v, showBasis: !!l.showBasis })
    }
    return { items, autoMode: has3d ? ('3d' as const) : ('2d' as const) }
  }, [lines, result])

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <Sidebar result={result} />
      <Viewport items={items} result={result} autoMode={autoMode} />
    </div>
  )
}
