import { useMemo } from 'react'
import { evaluateDocument, type DocResult } from '@/lang/evaluate'
import { isGroup } from '@/state/groups'
import { useStore } from '@/state/store'

/** Re-evaluates the document whenever a line's text or the angle unit changes. */
export function useEvaluation(): DocResult {
  // Group headers are labels, not definitions.
  const all = useStore((s) => s.lines)
  const lines = useMemo(() => all.filter((l) => !isGroup(l)), [all])
  const angle = useStore((s) => s.angle)
  // Key on texts only, so color/visibility changes don't re-run the evaluator.
  const key = lines.map((l) => `${l.id}\u0000${l.text}`).join('\u0001')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => evaluateDocument(lines, { angle }), [key, angle])
}
