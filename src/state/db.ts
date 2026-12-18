// Tiny promise wrapper around IndexedDB: one object store of saved graphs.

export interface DocRecord<T = unknown> {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  /** Serialized document (see persist.ts). */
  data: T
}

const DB_NAME = 'vector-playground'
const STORE = 'docs'

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

/** Run one request in a transaction and resolve with its result. */
async function run<R>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = fn(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export const getRecord = <T>(id: string) => run('readonly', (s) => s.get(id) as IDBRequest<DocRecord<T> | undefined>)

export const putRecord = <T>(r: DocRecord<T>) => run('readwrite', (s) => s.put(r)).then(() => undefined)

export const deleteRecord = (id: string) => run('readwrite', (s) => s.delete(id)).then(() => undefined)

/** All records, most recently edited first. */
export async function listRecords<T>(): Promise<DocRecord<T>[]> {
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<DocRecord<T>[]>)
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}
