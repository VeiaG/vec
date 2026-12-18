// A still picture of a saved graph (or an example) for the home screen, drawn with
// the docs' canvas renderer — dozens of WebGL viewports would exceed the browser's limit.

import { memo, useMemo } from 'react'
import { Preview, type PreviewItem } from '@/docs/Preview'
import { evaluateDocument } from '@/lang/evaluate'
import { spaceDim } from '@/lang/values'
import { drawnIds, isGroup } from '@/state/groups'
import type { Doc } from '@/state/store'

/** What a graph would draw, colored and filtered like the editor does it. */
export function previewItems(doc: Doc): PreviewItem[] {
  const lines = doc.lines.filter((l) => !isGroup(l))
  const result = evaluateDocument(lines, { angle: doc.angle })
  const drawn = drawnIds(doc.lines)
  const out: PreviewItem[] = []
  for (const l of lines) {
    const r = result.lines.get(l.id)
    const v = r?.value
    if (!v || r.error || !drawn.has(l.id) || spaceDim(v) === 0) continue
    if (v.kind === 'matrix' && !l.showBasis) continue
    out.push({ name: r.name, color: l.color, value: v, basis: !!l.showBasis })
  }
  return out
}

export const GraphThumb = memo(function GraphThumb({ doc, className }: { doc: Doc; className?: string }) {
  const items = useMemo(() => {
    try {
      return previewItems(doc)
    } catch {
      return []
    }
  }, [doc])
  return <Preview items={items} still coords={doc.coords} className={className} />
})
