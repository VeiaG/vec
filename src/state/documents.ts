// Saved-graph management on top of IndexedDB: new / open / rename / duplicate / delete / import / export.

import { useEffect, useState } from 'react'
import { deleteRecord, getRecord, listRecords, putRecord, type DocRecord } from './db'
import { deserialize, flushSave, freeName, newRecord, serialize, showRecord, type SDoc } from './persist'
import { makeLines, useStore, type Doc } from './store'

export type GraphRecord = DocRecord<SDoc>

const bumpList = () => useStore.setState((s) => ({ listVersion: s.listVersion + 1 }))

/** Save the open graph first, then switch to `rec`. */
async function switchTo(rec: GraphRecord) {
  await flushSave()
  showRecord(rec)
  bumpList()
}

export async function openGraph(id: string) {
  if (id === useStore.getState().docId) return
  const rec = await getRecord<SDoc>(id)
  if (rec) await switchTo(rec)
}

/** Create a graph (empty, or from given lines) and open it. */
export async function createGraph(name: string, lines: string[] = [''], opts: Partial<Doc> = {}) {
  const doc: Doc = { lines: makeLines(lines), angle: 'deg', view: 'auto', projection: 'persp', ...opts }
  const rec = newRecord(name.trim() || (await freeName('Untitled')), serialize(doc))
  await putRecord(rec)
  await switchTo(rec)
  if (lines.length === 1 && lines[0] === '') useStore.getState().focus(useStore.getState().lines[0]?.id ?? null)
}

export async function renameGraph(id: string, name: string) {
  const clean = name.trim()
  if (!clean) return
  if (id === useStore.getState().docId) {
    // The autosave picks the new name up together with the content.
    useStore.setState({ docName: clean })
    document.title = `${clean} — Vector Playground`
    return
  }
  const rec = await getRecord<SDoc>(id)
  if (!rec) return
  await putRecord({ ...rec, name: clean })
  bumpList()
}

export async function duplicateGraph(id: string) {
  await flushSave()
  const rec = await getRecord<SDoc>(id)
  if (!rec) return
  const copy = newRecord(await freeName(`${rec.name} copy`), rec.data)
  await putRecord(copy)
  await switchTo(copy)
}

/** Delete a graph; if it was open, move to the most recent other one (or a fresh graph). */
export async function deleteGraph(id: string) {
  await deleteRecord(id)
  if (id !== useStore.getState().docId) {
    bumpList()
    return
  }
  const next = (await listRecords<SDoc>())[0]
  if (next) {
    showRecord(next)
    bumpList()
  } else {
    await createGraph(await freeName('Untitled'))
  }
}

// ── files ──

interface GraphFile {
  format: 'vector-playground'
  version: 1
  name: string
  data: SDoc
}

export async function exportGraph() {
  await flushSave()
  const s = useStore.getState()
  const file: GraphFile = { format: 'vector-playground', version: 1, name: s.docName, data: serialize(s) }
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${s.docName.replace(/[\\/:*?"<>|]+/g, '_') || 'graph'}.vector.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Import a file written by exportGraph as a new graph. Throws a readable error on bad input. */
export async function importGraph(file: File) {
  let parsed: GraphFile
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new Error('Not a JSON file')
  }
  if (parsed?.format !== 'vector-playground' || !deserialize(parsed.data)) throw new Error('Not a Vector Playground graph')
  const rec = newRecord(await freeName(String(parsed.name || 'Imported graph')), parsed.data)
  await putRecord(rec)
  await switchTo(rec)
}

/** All saved graphs, most recent first; refetched whenever anything is saved. */
export function useGraphList(enabled = true): GraphRecord[] {
  const version = useStore((s) => s.listVersion)
  const [list, setList] = useState<GraphRecord[]>([])
  useEffect(() => {
    if (!enabled) return
    let alive = true
    listRecords<SDoc>().then((l) => alive && setList(l))
    return () => {
      alive = false
    }
  }, [version, enabled])
  return list
}

/** "just now", "5 min ago", "yesterday", … */
export function relativeTime(t: number): string {
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  const sec = Math.round((t - Date.now()) / 1000)
  if (Math.abs(sec) < 45) return 'just now'
  const min = Math.round(sec / 60)
  if (Math.abs(min) < 60) return rtf.format(min, 'minute')
  const h = Math.round(min / 60)
  if (Math.abs(h) < 24) return rtf.format(h, 'hour')
  const d = Math.round(h / 24)
  if (Math.abs(d) < 30) return rtf.format(d, 'day')
  return new Date(t).toLocaleDateString()
}
