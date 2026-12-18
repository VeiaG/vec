// Picks the screen from the path: /app → your graphs, /g/<id> → the editor for that graph,
// /login, /account, /admin, /consent → those screens.

import { useEffect } from 'react'
import { toast } from 'sonner'
import App from '@/App'
import { AccountPage } from '@/components/AccountPage'
import { AdminPage } from '@/components/AdminPage'
import { ConsentPage } from '@/components/ConsentPage'
import { Home } from '@/components/Home'
import { LoginPage } from '@/components/LoginPage'
import { useSession } from '@/lib/authClient'
import { setSignedIn } from '@/state/cloud'
import { openRecord } from '@/state/persist'
import { graphIdOf, navigate, usePath } from '@/state/router'
import { useStore } from '@/state/store'

const PAGES: Record<string, () => React.ReactNode> = {
  '/app': () => <Home />,
  '/login': () => <LoginPage />,
  '/account': () => <AccountPage />,
  '/admin': () => <AdminPage />,
  '/consent': () => <ConsentPage />,
}

export function AppRoot() {
  const path = usePath()
  const id = graphIdOf(path)
  const page = PAGES[path.replace(/\/+$/, '') || '/']
  useSessionSync()

  useEffect(() => {
    if (!page && !id) navigate('/app', true)
  }, [page, id])

  if (id) return <EditorRoute id={id} />
  return page ? page() : null
}

/** Keep the cloud store in step with the session (sign in / out, also in another tab). */
function useSessionSync() {
  const { data: session, isPending } = useSession()
  const userId = session?.user.id
  useEffect(() => {
    if (!isPending) setSignedIn(userId ?? null)
  }, [isPending, userId])
}

function EditorRoute({ id }: { id: string }) {
  const docId = useStore((s) => s.docId)

  useEffect(() => {
    let alive = true
    openRecord(id).then((r) => {
      if (!alive) return
      if (!r.ok) {
        toast.error(r.message)
        navigate('/app', true)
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
