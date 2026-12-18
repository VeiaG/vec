// /consent: an app (an AI client using the MCP endpoint) asks for access to the account.
// Reached from the OAuth authorize step; the signed request travels in the URL, and the
// auth client adds it to the consent call.

import { useEffect, useState } from 'react'
import { Cloud, Loader2, ShieldCheck, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { authClient, inOAuthFlow, useSession } from '@/lib/authClient'
import { navigate } from '@/state/router'
import { AppHeader, Avatar } from './AppHeader'

interface PublicClient {
  client_id: string
  client_name?: string
  client_uri?: string
}

export function ConsentPage() {
  const { data: session, isPending } = useSession()
  const [client, setClient] = useState<PublicClient | null>(null)
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const params = new URLSearchParams(location.search)
  const clientId = params.get('client_id') ?? ''

  useEffect(() => {
    document.title = 'Allow access — Vec'
    if (!inOAuthFlow()) navigate('/app', true)
  }, [])
  useEffect(() => {
    if (!clientId) return
    authClient
      .$fetch<PublicClient>('/oauth2/public-client', { method: 'GET', query: { client_id: clientId } })
      .then((r) => setClient(r.data ?? { client_id: clientId }), () => setClient({ client_id: clientId }))
  }, [clientId])

  const answer = async (accept: boolean) => {
    setBusy(accept ? 'allow' : 'deny')
    setError(null)
    const r = await authClient.$fetch<{ url?: string }>('/oauth2/consent', { method: 'POST', body: { accept } })
    if (r.error || !r.data?.url) {
      setBusy(null)
      setError(r.error?.message ?? 'This request has expired. Start connecting again from the app.')
      return
    }
    location.href = r.data.url
  }

  // Signed out in between: sign in, then the flow continues from the login page.
  useEffect(() => {
    if (!isPending && !session) navigate(`/login${location.search}`, true)
  }, [isPending, session])
  if (!session) return null

  // The app chooses its own name: show it as a claim, not as something Vec vouches for.
  const name = client?.client_name?.trim() || 'An app'
  const { email, name: userName } = session.user

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto flex max-w-md flex-col px-5 pt-16 pb-24">
        <img src="/favicon.svg" alt="" className="size-12 self-center" />
        <h1 className="mt-5 text-center text-2xl font-semibold tracking-tight">
          {client ? (
            <>
              <span className="break-words">{name}</span> wants to use your Vec account
            </>
          ) : (
            'Allow access?'
          )}
        </h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">Usually an AI assistant (like Claude) connecting through Vec’s MCP server.</p>

        <div className="mt-8 flex items-center gap-3 rounded-xl border p-3">
          <Avatar name={userName || email} />
          <div className="min-w-0 text-sm">
            <div className="truncate font-medium">{userName || email}</div>
            {userName ? <div className="truncate text-xs text-muted-foreground">{email}</div> : null}
          </div>
        </div>

        <ul className="mt-4 grid gap-3 rounded-xl border p-4 text-sm">
          <li className="flex gap-2.5">
            <Cloud className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <b className="font-medium">Read, create and edit your cloud graphs.</b> Changes show up live in any open editor.
            </span>
          </li>
          <li className="flex gap-2.5">
            <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>See your name and email.</span>
          </li>
          <li className="flex gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>It can’t see graphs kept only in your browser, delete graphs, or change your account.</span>
          </li>
        </ul>

        {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={!!busy} onClick={() => void answer(false)}>
            {busy === 'deny' ? <Loader2 className="animate-spin" /> : null} Deny
          </Button>
          <Button disabled={!!busy} onClick={() => void answer(true)}>
            {busy === 'allow' ? <Loader2 className="animate-spin" /> : null} Allow
          </Button>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Only allow apps you started connecting yourself. Client id: <code className="break-all">{clientId}</code>
        </p>
      </main>
    </div>
  )
}
