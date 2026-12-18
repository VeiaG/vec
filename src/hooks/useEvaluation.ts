import { useMemo } from 'react'
import { evaluateDocument, type DocResult } from '@/lang/evaluate'
import { useStore } from '@/state/store'

/** Re-evaluates the document whenever a line's text or the angle unit changes. */
export function useEvaluation(): DocResult {
  const lines = useStore((s) => s.lines)
  const angle = useStore((s) => s.angle)
  // Key on texts only, so color/visibility changes don't re-run the evaluator.
  const key = lines.map((l) => `${l.id}\u0000${l.text}`).join('\u0001')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => evaluateDocument(lines, { angle }), [key, angle])
}
