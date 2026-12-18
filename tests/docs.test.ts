import { describe, expect, it } from 'vitest'
import { BUILTINS } from '@/lang/builtins'
import { evaluateDocument } from '@/lang/evaluate'
import { EX, type Example } from '@/docs/examples'
import { FN_DOCS } from '@/docs/fnDocs'
import { EXAMPLES } from '@/state/examples'

/** Every example in the docs must evaluate cleanly unless it is meant to show errors. */
function errorsOf(ex: Example): string[] {
  const res = evaluateDocument(ex.lines.map((text, i) => ({ id: String(i), text })), { angle: ex.angle ?? 'deg' })
  return ex.lines.flatMap((t, i) => {
    const e = res.lines.get(String(i))?.error
    return e ? [`${t} → ${e}`] : []
  })
}

const all: [string, Example][] = [
  ...Object.entries(EX as Record<string, Example>),
  ...EXAMPLES.map((e): [string, Example] => [`app: ${e.title}`, { lines: e.lines }]),
  ...Object.entries(FN_DOCS).flatMap(([name, d]) => d.examples.map((e, i): [string, Example] => [`${name}#${i}`, e])),
]

describe('docs', () => {
  it('documents every builtin', () => {
    expect(Object.keys(BUILTINS).filter((n) => !FN_DOCS[n])).toEqual([])
  })
  it.each(all.filter(([, e]) => !e.errors))('example %s evaluates without errors', (_, ex) => {
    expect(errorsOf(ex)).toEqual([])
  })
})
