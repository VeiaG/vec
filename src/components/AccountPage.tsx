// /account: who you are, cloud usage, export, sign out, delete the account.

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Cloud, Download, HardDriveDownload, Loader2, LogOut, Shield, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { authClient, authMessage, useSession } from '@/lib/authClient'
import { useCloud } from '@/state/cloud'
import { exportAll, moveGraph } from '@/state/documents'
import { navigate } from '@/state/router'
import { AppHeader, Avatar, formatBytes, signOut } from './AppHeader'

export function AccountPage() {
  const { data: session, isPending } = useSession()
  const me = useCloud((s) => s.me)
  const graphs = useCloud((s) => s.graphs)
  const [moving, setMoving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    document.title = 'Account — Vec'
  }, [])
  useEffect(() => {
    if (!isPending && !session) navigate('/login', true)
  }, [isPending, session])
  if (!session) return null

  const { name, email } = session.user
  const used = me?.usage.graphs ?? 0
  const limit = me?.graphLimit ?? null

  const moveAllHome = async () => {
    setMoving(true)
    let n = 0
    try {
      for (const g of graphs ?? []) {
        await moveGraph(g.id, 'local')
        n++
      }
      toast.success(n ? `Moved ${n} ${n === 1 ? 'graph' : 'graphs'} to this browser` : 'No cloud graphs to move')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setMoving(false)
    }
  }

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 pt-10 pb-24 sm:px-8">
        <section className="flex items-center gap-4">
          <Avatar name={name || email} className="size-14 text-xl" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{name || email}</h1>
            <p className="flex items-center gap-2 truncate text-sm text-muted-foreground">
              {email}
              {me?.admin ? (
                <span className="flex items-center gap-1 rounded-md border px-1.5 py-px text-xs text-foreground">
                  <Shield className="size-3" /> Admin
                </span>
              ) : null}
            </p>
          </div>
        </section>

        <Card title="Cloud graphs" icon={<Cloud className="size-4" />}>
          <div className="flex items-baseline justify-between text-sm">
            <span>
              <b className="text-2xl font-semibold tabular-nums">{used}</b>
              <span className="text-muted-foreground">{limit === null ? ' graphs · no limit' : ` of ${limit} graphs`}</span>
            </span>
            <span className="text-muted-foreground">{formatBytes(me?.usage.bytes ?? 0)}</span>
          </div>
          {limit !== null ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, (used / Math.max(1, limit)) * 100)}%` }} />
            </div>
          ) : null}
          <p className="mt-3 text-sm text-muted-foreground">
            Cloud graphs open on any device where you sign in. Graphs kept in a browser have no limits and never leave it.
            {me?.maxLines ? ` A cloud graph can have up to ${me.maxLines} lines.` : ''}
          </p>
          {me?.serverFull ? <p className="mt-2 text-sm text-amber-600 dark:text-amber-400">{me.serverFull}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void exportAll()}>
              <Download /> Export all graphs
            </Button>
            <Button variant="outline" size="sm" disabled={moving || !used} onClick={() => void moveAllHome()}>
              {moving ? <Loader2 className="animate-spin" /> : <HardDriveDownload />} Move all to this browser
            </Button>
          </div>
        </Card>

        <Card title="Session">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void signOut()}>
              <LogOut /> Sign out
            </Button>
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 /> Delete account…
            </Button>
          </div>
        </Card>
      </main>
      <DeleteAccountDialog open={deleting} onOpenChange={setDeleting} cloudCount={used} onMoveAll={moveAllHome} />
    </div>
  )
}

function Card({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  )
}

function DeleteAccountDialog({
  open,
  onOpenChange,
  cloudCount,
  onMoveAll,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  cloudCount: number
  onMoveAll: () => Promise<void>
}) {
  const [password, setPassword] = useState('')
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    if (keep && cloudCount) await onMoveAll()
    const res = await authClient.deleteUser({ password: password || undefined })
    setBusy(false)
    if (res.error) {
      setError(authMessage(res.error))
      return
    }
    onOpenChange(false)
    toast.success('Your account is deleted')
    navigate('/')
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes your account and its cloud graphs from the server. It can’t be undone. Graphs in this browser stay.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          id="delete-account"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void confirm()
          }}
        >
          {cloudCount ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={keep} onCheckedChange={(v) => setKeep(!!v)} />
              First move my {cloudCount} cloud {cloudCount === 1 ? 'graph' : 'graphs'} to this browser
            </label>
          ) : null}
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button type="submit" form="delete-account" variant="destructive" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : null} Delete account
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
