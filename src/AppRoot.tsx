// Picks the screen from the path: / → home, /g/<id> → the editor for that graph.

import { useEffect } from 'react'
import { toast } from 'sonner'
import App from '@/App'
import { Home } from '@/components/Home'
import { openRecord } from '@/state/persist'
import { graphIdOf, navigate, usePath } from '@/state/router'
import { useStore } from '@/state/store'

export function AppRoot() {
  const path = usePath()
  const id = graphIdOf(path)
  const home = path === '/'

  useEffect(() => {
    if (!home && !id) navigate('/', true)
  }, [home, id])

  if (id) return <EditorRoute id={id} />
  return home ? <Home /> : null
}

function EditorRoute({ id }: { id: string }) {
  const docId = useStore((s) => s.docId)

  useEffect(() => {
    let alive = true
    openRecord(id).then((ok) => {
      if (!alive) return
      if (!ok) {
        toast.error('That graph isn’t saved in this browser')
        navigate('/', true)
        return
      }
      const s = useStore.getState()
      document.title = `${s.docName || 'Untitled'} — Vec`
      // A brand-new empty graph: put the cursor in its first line.
      if (s.lines.length === 1 && !s.lines[0].text) s.focus(s.lines[0].id)
    })
    return () => {
      alive = false
    }
  }, [id])

  // Keep the editor (and its 3D viewport) mounted while switching graphs; only the very first load is blank.
  if (!docId) return <div className="h-dvh bg-background" />
  return <App />
}
