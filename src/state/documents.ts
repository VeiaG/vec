// Saved-graph management on top of IndexedDB: new / open / rename / duplicate / delete / import / export.
// Opening a graph is a navigation to /g/<id>; the editor route loads it.

import { useEffect, useState } from 'react'
import { deleteRecord, getRecord, listRecords, putRecord, type DocRecord } from './db'
import { deserialize, flushSave, freeName, newRecord, serialize, type SDoc } from './persist'
import { graphIdOf, graphPath, navigate } from './router'
import { makeLines, useStore, type Doc } from './store'

export type GraphRecord = DocRecord<SDoc>

const bumpList = () => useStore.setState((s) => ({ listVersion: s.listVersion + 1 }))

export function openGraph(id: string) {
  navigate(graphPath(id))
}

/** Create a graph (empty, or from given lines) and open it. */
export async function createGraph(name: string, lines: string[] = [''], opts: Partial<Doc> = {}) {
  const doc: Doc = { lines: makeLines(lines), angle: 'deg', view: 'auto', projection: 'persp', ...opts }
  const rec = newRecord(name.trim() || (await freeName('Untitled')), serialize(doc))
  await putRecord(rec)
  bumpList()
  openGraph(rec.id)
  return rec.id
}

export async function renameGraph(id: string, name: string) {
  const clean = name.trim()
  if (!clean) return
  if (id === useStore.getState().docId) {
    // The autosave picks the new name up together with the content.
    useStore.setState({ docName: clean })
    if (graphIdOf(location.pathname)) document.title = `${clean} — Vec`
    await flushSave()
    bumpList()
    return
  }
  const rec = await getRecord<SDoc>(id)
  if (!rec) return
  await putRecord({ ...rec, name: clean })
  bumpList()
}

/** Copy a graph; open the copy unless `open` is false. Returns the copy's id. */
export async function duplicateGraph(id: string, open = true): Promise<string | null> {
  await flushSave()
  const rec = await getRecord<SDoc>(id)
  if (!rec) return null
  const copy = newRecord(await freeName(`${rec.name} copy`), rec.data)
  await putRecord(copy)
  bumpList()
  if (open) openGraph(copy.id)
  return copy.id
}

/** Delete a graph. If it is the one open in the editor, go back to the list. */
export async function deleteGraph(id: string) {
  await deleteRecord(id)
  if (id === useStore.getState().docId) {
    // Nothing left to autosave into.
    useStore.setState({ docId: '', docName: '' })
    if (graphIdOf(location.pathname)) navigate('/')
  }
  bumpList()
}

/** Put a deleted graph back (Undo). */
export async function restoreGraph(rec: GraphRecord) {
  await putRecord(rec)
  bumpList()
}

// ── files ──

interface GraphFile {
  format: 'vector-playground'
  version: 1
  name: string
  data: SDoc
}

interface GraphBundle {
  format: 'vec-graphs'
  version: 1
  graphs: { name: string; createdAt: number; updatedAt: number; data: SDoc }[]
}

const fileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, '_') || 'graph'

function download(name: string, content: unknown) {
  const blob = new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Save a graph (default: the open one) as a .vector.json file. */
export async function exportGraph(id = useStore.getState().docId) {
  await flushSave()
  const rec = await getRecord<SDoc>(id)
  if (!rec) return
  const file: GraphFile = { format: 'vector-playground', version: 1, name: rec.name, data: rec.data }
  download(`${fileName(rec.name)}.vector.json`, file)
}

/** Every saved graph in one file. */
export async function exportAll(): Promise<number> {
  await flushSave()
  const records = await listRecords<SDoc>()
  const bundle: GraphBundle = {
    format: 'vec-graphs',
    version: 1,
    graphs: records.map((r) => ({ name: r.name, createdAt: r.createdAt, updatedAt: r.updatedAt, data: r.data })),
  }
  download(`vec-graphs-${new Date().toISOString().slice(0, 10)}.json`, bundle)
  return records.length
}

/**
 * Import a file written by exportGraph (one graph) or exportAll (many) as new graphs.
 * Returns the new ids; throws a readable error on bad input.
 */
export async function importFile(file: File): Promise<string[]> {
  let parsed: Partial<GraphFile> & Partial<GraphBundle>
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new Error('Not a JSON file')
  }
  const items =
    parsed?.format === 'vec-graphs' && Array.isArray(parsed.graphs)
      ? parsed.graphs
      : parsed?.format === 'vector-playground'
        ? [{ name: String(parsed.name ?? ''), createdAt: 0, updatedAt: 0, data: parsed.data as SDoc }]
        : null
  if (!items) throw new Error('Not a Vec graph file')
  const ids: string[] = []
  for (const g of items) {
    if (!deserialize(g.data)) continue
    const rec = newRecord(await freeName(String(g.name || 'Imported graph')), g.data)
    if (g.createdAt) rec.createdAt = g.createdAt
    await putRecord(rec)
    ids.push(rec.id)
  }
  if (!ids.length) throw new Error('No readable graphs in this file')
  bumpList()
  return ids
}

/** All saved graphs, most recent first (null while loading); refetched whenever anything is saved. */
export function useGraphList(): GraphRecord[] | null {
  const version = useStore((s) => s.listVersion)
  const [list, setList] = useState<GraphRecord[] | null>(null)
  useEffect(() => {
    let alive = true
    listRecords<SDoc>().then((l) => alive && setList(l))
    return () => {
      alive = false
    }
  }, [version])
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
