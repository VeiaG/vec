// Cloud graphs: stored on the server for signed-in users (/api/graphs). Their ids start
// with "c"; local (IndexedDB) ones with "l", so a /g/<id> URL says where a graph lives.

import { create } from 'zustand'
import type { SDoc } from './persist'

export interface CloudGraph {
  id: string
  name: string
  data: SDoc
  lines: number
  bytes: number
  version: number
  createdAt: number
  updatedAt: number
}

export interface Me {
  admin: boolean
  usage: { graphs: number; bytes: number }
  /** null = unlimited (admins). */
  graphLimit: number | null
  maxLines: number | null
  maxBytes: number | null
  /** Set when the server-wide cap is reached (regular users can't add cloud graphs). */
  serverFull: string | null
}

export const isCloudId = (id: string) => id.startsWith('c')

export class CloudError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      credentials: 'same-origin',
      ...rest,
      headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...rest.headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    })
  } catch {
    throw new CloudError(0, 'offline', 'Can’t reach the server — check your connection.')
  }
  const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null
  if (!res.ok) throw new CloudError(res.status, body?.error ?? 'error', body?.message ?? `Server error (${res.status})`)
  return body as T
}

interface CloudState {
  /** null while signed out or not loaded yet. */
  me: Me | null
  graphs: CloudGraph[] | null
  signedIn: boolean
}

export const useCloud = create<CloudState>(() => ({ me: null, graphs: null, signedIn: false }))

/** Reload usage and the graph list (after sign-in, and after anything that changes them). */
export async function refreshCloud() {
  if (!useCloud.getState().signedIn) return
  try {
    const [me, graphs] = await Promise.all([api<Me>('/me'), api<CloudGraph[]>('/graphs')])
    useCloud.setState({ me, graphs })
  } catch (e) {
    if (e instanceof CloudError && e.status === 401) useCloud.setState({ me: null, graphs: null, signedIn: false })
  }
}

let currentUser: string | null = null

/** Called when the session changes: load that user's cloud graphs, or forget them on sign-out. */
export function setSignedIn(userId: string | null) {
  if (userId === currentUser) return
  currentUser = userId
  useCloud.setState(userId ? { signedIn: true, me: null, graphs: null } : { signedIn: false, me: null, graphs: null })
  if (userId) void refreshCloud()
}

export const getCloudGraph = (id: string) => api<CloudGraph>(`/graphs/${encodeURIComponent(id)}`)

export async function createCloudGraph(name: string, data: SDoc, createdAt?: number) {
  const g = await api<CloudGraph>('/graphs', { method: 'POST', json: { name, data, createdAt } })
  void refreshCloud()
  return g
}

export async function updateCloudGraph(id: string, patch: { name?: string; data?: SDoc }) {
  const r = await api<{ version: number; updatedAt: number }>(`/graphs/${encodeURIComponent(id)}`, { method: 'PUT', json: patch })
  // Keep the cached list in step without refetching it on every autosave.
  useCloud.setState((s) => ({
    graphs: s.graphs?.map((g) => (g.id === id ? { ...g, ...patch, version: r.version, updatedAt: r.updatedAt } : g)) ?? null,
  }))
  return r
}

export async function deleteCloudGraph(id: string) {
  await api(`/graphs/${encodeURIComponent(id)}`, { method: 'DELETE' })
  void refreshCloud()
}

/** Whether the signed-in user can add a cloud graph now, and if not, why. */
export function useCloudRoom(): { can: boolean; why?: string; label?: string } {
  const me = useCloud((s) => s.me)
  if (!me) return { can: false }
  const { graphs } = me.usage
  const label = me.graphLimit === null ? `${graphs}` : `${graphs} of ${me.graphLimit}`
  if (me.serverFull) return { can: false, why: me.serverFull, label }
  if (me.graphLimit !== null && graphs >= me.graphLimit) return { can: false, why: `You’re using all ${me.graphLimit} cloud graphs.`, label }
  return { can: true, label }
}
