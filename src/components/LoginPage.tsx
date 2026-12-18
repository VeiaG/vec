// /login: sign in or create an account (email + password; GitHub when the server has it).

import { useEffect, useState } from 'react'
import { Cloud, HardDrive, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authClient, authMessage, inOAuthFlow, useSession } from '@/lib/authClient'
import { api } from '@/state/cloud'
import { navigate } from '@/state/router'
import { AppHeader } from './AppHeader'

interface PublicConfig {
  registrationOpen: boolean
  github: boolean
}

export function LoginPage() {
  const { data: session } = useSession()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [cfg, setCfg] = useState<PublicConfig | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Sign in — Vec'
    api<PublicConfig>('/config').then(setCfg, () => setCfg({ registrationOpen: false, github: false }))
  }, [])
  // An app connecting over OAuth opened this page: after signing in, the auth server sends the
  // browser on to the consent page by itself.
  const oauth = inOAuthFlow()
  // Already signed in (or just did): back to the graphs.
  useEffect(() => {
    if (session && !oauth) navigate('/', true)
  }, [session, oauth])

  const up = mode === 'up'
  const submit = async () => {
    setBusy(true)
    setError(null)
    const res = up ? await authClient.signUp.email({ name: name.trim() || email.split('@')[0], email, password }) : await authClient.signIn.email({ email, password })
    if (res.error) {
      setBusy(false)
      setError(authMessage(res.error))
      return
    }
    // OAuth: the response says where to go next (the consent page, or straight back to the app).
    const next = (res.data as { url?: string; redirect?: boolean } | null)?.url
    if (oauth && next) location.href = next
    else setBusy(false)
  }

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto flex max-w-sm flex-col px-5 pt-16 pb-24">
        <img src="/favicon.svg" alt="" className="size-12 self-center" />
        <h1 className="mt-5 text-center text-2xl font-semibold tracking-tight">{up ? 'Create your account' : 'Sign in to Vec'}</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {oauth
            ? 'An app wants to connect to your Vec account. Sign in to continue.'
            : up
              ? 'Cloud graphs open on any device and AI agents can work on them.'
              : 'Your cloud graphs are waiting.'}
        </p>

        <form
          className="mt-8 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {up ? <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" autoComplete="name" /> : null}
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" autoFocus />
          <Input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={up ? 'Password (8+ characters)' : 'Password'}
            autoComplete={up ? 'new-password' : 'current-password'}
          />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={busy || (up && cfg?.registrationOpen === false)}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {up ? 'Create account' : 'Sign in'}
          </Button>
        </form>

        {cfg?.github ? (
          <>
            <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
            </div>
            <Button
              variant="outline"
              onClick={() => void authClient.signIn.social({ provider: 'github', callbackURL: oauth ? `/login${location.search}` : '/' })}
            >
              <GitHubMark /> Continue with GitHub
            </Button>
          </>
        ) : null}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {up ? (
            <>
              Have an account?{' '}
              <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => setMode('in')}>
                Sign in
              </button>
            </>
          ) : cfg?.registrationOpen === false ? (
            'New sign-ups are closed right now.'
          ) : (
            <>
              New here?{' '}
              <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => setMode('up')}>
                Create an account
              </button>
            </>
          )}
        </p>

        <div className="mt-10 grid gap-2 rounded-xl border p-4 text-sm">
          <p className="flex gap-2">
            <HardDrive className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <b className="font-medium">No account needed</b> to use Vec: graphs in this browser are free and unlimited.
            </span>
          </p>
          <p className="flex gap-2">
            <Cloud className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <b className="font-medium">Cloud graphs</b> live in your account — a few per person, so the server stays healthy.
            </span>
          </p>
        </div>
      </main>
    </div>
  )
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4 fill-current">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}
