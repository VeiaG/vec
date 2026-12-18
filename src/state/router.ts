// Tiny client-side router for the app part of the SPA (the docs have their own):
//   /         home — the list of graphs
//   /g/<id>   the editor for one graph

import { useSyncExternalStore } from 'react'

const NAV = 'vec-nav'

const subscribe = (cb: () => void) => {
  addEventListener('popstate', cb)
  addEventListener(NAV, cb)
  return () => {
    removeEventListener('popstate', cb)
    removeEventListener(NAV, cb)
  }
}

/** The current pathname; re-renders on navigate() and Back/Forward. */
export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname)

/** Go to an in-app path (adds a history entry unless `replace`). */
export function navigate(to: string, replace = false) {
  if (location.pathname + location.search + location.hash === to) return
  if (replace) history.replaceState(null, '', to)
  else history.pushState(null, '', to)
  dispatchEvent(new Event(NAV))
}

export const graphPath = (id: string) => `/g/${encodeURIComponent(id)}`

/** The graph id in a /g/<id> path, if any. */
export function graphIdOf(path: string): string | null {
  const m = /^\/g\/([^/]+)\/?$/.exec(path)
  return m ? decodeURIComponent(m[1]) : null
}

/** An <a> click that should stay in the app (plain left click, no new-tab modifiers). */
export function isPlainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
}
