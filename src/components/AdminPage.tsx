// /admin: server usage, limits and sign-ups, and each user's role and cloud-graph limit.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, Dices, KeyRound, Loader2, Search, Shield } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { authClient, authMessage, useSession } from '@/lib/authClient'
import { api, refreshCloud, useCloud } from '@/state/cloud'
import { relativeTime } from '@/state/documents'
import { navigate } from '@/state/router'
import { AppHeader, Avatar, formatBytes } from './AppHeader'

interface Settings {
  registrationOpen: boolean
  defaultGraphLimit: number
  globalGraphCap: number
  globalBytesCap: number
  maxLines: number
  maxBytes: number
  writesPerMinute: number
}

interface Overview {
  settings: Settings
  users: number
  regular: { graphs: number; bytes: number }
  all: { graphs: number; bytes: number }
}

interface UserRow {
  id: string
  name: string
  email: string
  role: string | null
  banned: number | null
  graphLimit: number | null
  createdAt: string | number
  graphs: number
  bytes: number
  lastSave: number | null
}

const MB = 1024 * 1024
const KB = 1024

export function AdminPage() {
  const { data: session, isPending } = useSession()
  const me = useCloud((s) => s.me)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [users, setUsers] = useState<UserRow[] | null>(null)

  const load = useCallback(async () => {
    try {
      const [o, u] = await Promise.all([api<Overview>('/admin/overview'), api<UserRow[]>('/admin/users')])
      setOverview(o)
      setUsers(u)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }, [])

  useEffect(() => {
    document.title = 'Admin — Vec'
  }, [])
  useEffect(() => {
    if (!isPending && !session) navigate('/login', true)
  }, [isPending, session])
  useEffect(() => {
    if (me?.admin) void load()
    else if (me && !me.admin) navigate('/app', true)
  }, [me, load])

  if (!overview || !users) {
    return (
      <div className="min-h-dvh">
        <AppHeader />
        <div className="flex justify-center pt-24 text-muted-foreground">
          <Loader2 className="animate-spin" />
        </div>
      </div>
    )
  }

  const s = overview.settings
  return (
    <div className="min-h-dvh">
      <AppHeader>
        <span className="ml-1 flex items-center gap-1 rounded-md border px-1.5 py-px text-xs text-muted-foreground">
          <Shield className="size-3" /> Admin
        </span>
      </AppHeader>
      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-5 pt-8 pb-24 sm:px-8">
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Users" value={String(overview.users)} />
          <Stat
            label="Cloud graphs (users)"
            value={String(overview.regular.graphs)}
            of={`of ${s.globalGraphCap}`}
            frac={overview.regular.graphs / s.globalGraphCap}
          />
          <Stat
            label="Storage (users)"
            value={formatBytes(overview.regular.bytes)}
            of={`of ${formatBytes(s.globalBytesCap)}`}
            frac={overview.regular.bytes / s.globalBytesCap}
          />
          <Stat label="All, incl. admins" value={`${overview.all.graphs}`} of={formatBytes(overview.all.bytes)} />
        </section>

        <SettingsForm key={JSON.stringify(s)} settings={s} onSaved={(next) => setOverview({ ...overview, settings: next })} />

        <UsersTable users={users} defaultLimit={s.defaultGraphLimit} selfId={session?.user.id ?? ''} onChanged={load} />
      </main>
    </div>
  )
}

function Stat({ label, value, of, frac }: { label: string; value: string; of?: string; frac?: number }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {of ? <span className="text-xs text-muted-foreground">{of}</span> : null}
      </div>
      {frac !== undefined ? (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full ${frac >= 0.9 ? 'bg-destructive' : 'bg-primary'}`}
            style={{ width: `${Math.min(100, Math.max(frac > 0 ? 2 : 0, frac * 100))}%` }}
          />
        </div>
      ) : null}
    </div>
  )
}

/** Numeric settings, shown in friendly units (MB / KB) and converted back on save. */
const FIELDS: { key: Exclude<keyof Settings, 'registrationOpen'>; label: string; hint: string; unit?: number; suffix?: string }[] = [
  { key: 'defaultGraphLimit', label: 'Cloud graphs per user', hint: 'Default for new and existing users without their own limit.' },
  { key: 'globalGraphCap', label: 'Server-wide cloud graphs', hint: 'All regular users together. Admins don’t count.' },
  { key: 'globalBytesCap', label: 'Server-wide storage', hint: 'All regular users’ graphs together.', unit: MB, suffix: 'MB' },
  { key: 'maxLines', label: 'Lines per graph', hint: 'For regular users.' },
  { key: 'maxBytes', label: 'Size per graph', hint: 'For regular users.', unit: KB, suffix: 'KB' },
  { key: 'writesPerMinute', label: 'Saves per minute', hint: 'Per user; the editor autosaves about once a second while typing.' },
]

function SettingsForm({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const initial = useMemo(() => {
    const v: Record<string, string> = {}
    for (const f of FIELDS) v[f.key] = String(Math.round(settings[f.key] / (f.unit ?? 1)))
    return v
  }, [settings])
  const [values, setValues] = useState(initial)
  const [open, setOpen] = useState(settings.registrationOpen)
  const [busy, setBusy] = useState(false)

  const dirty = open !== settings.registrationOpen || FIELDS.some((f) => values[f.key] !== initial[f.key])
  const save = async () => {
    const patch: Record<string, unknown> = { registrationOpen: open }
    for (const f of FIELDS) {
      const n = Number(values[f.key])
      if (!Number.isFinite(n) || n < 0 || values[f.key].trim() === '') {
        toast.error(`${f.label}: enter a number ≥ 0`)
        return
      }
      patch[f.key] = Math.round(n * (f.unit ?? 1))
    }
    setBusy(true)
    try {
      onSaved(await api<Settings>('/admin/settings', { method: 'PUT', json: patch }))
      void refreshCloud()
      toast.success('Settings saved')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold tracking-tight">Limits</h2>
      <form
        className="rounded-xl border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={open} onCheckedChange={(v) => setOpen(!!v)} />
          Anyone can create an account
        </label>
        <div className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{f.label}</span>
              <div className="relative">
                <Input
                  inputMode="numeric"
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className={f.suffix ? 'pr-10' : undefined}
                />
                {f.suffix ? (
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">{f.suffix}</span>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">{f.hint}</span>
            </label>
          ))}
        </div>
        <div className="mt-5 flex justify-end">
          <Button type="submit" disabled={!dirty || busy}>
            {busy ? <Loader2 className="animate-spin" /> : null} Save
          </Button>
        </div>
      </form>
    </section>
  )
}

function UsersTable({ users, defaultLimit, selfId, onChanged }: { users: UserRow[]; defaultLimit: number; selfId: string; onChanged: () => void }) {
  const [query, setQuery] = useState('')
  const [passwordFor, setPasswordFor] = useState<UserRow | null>(null)
  const q = query.trim().toLowerCase()
  const shown = q ? users.filter((u) => u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)) : users

  const patch = async (id: string, body: Record<string, unknown>, done: string) => {
    try {
      await api(`/admin/users/${id}`, { method: 'PATCH', json: body })
      toast.success(done)
      onChanged()
      if (id === selfId) void refreshCloud()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Users</h2>
        <div className="relative ml-auto w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="h-8 pl-8" />
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">User</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
              <th className="px-4 py-2.5 font-medium">Cloud graphs</th>
              <th className="px-4 py-2.5 font-medium">Limit</th>
              <th className="px-4 py-2.5 font-medium">Last save</th>
              <th className="px-4 py-2.5 font-medium">Joined</th>
              <th className="w-0 px-2 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => {
              const admin = (u.role ?? '').split(',').includes('admin')
              return (
                <tr key={u.id} className="border-b last:border-0">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name || u.email} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {u.name || '—'}
                          {u.id === selfId ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span> : null}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={admin ? 'admin' : 'user'}
                      disabled={u.id === selfId}
                      onChange={(e) => void patch(u.id, { role: e.target.value }, `${u.email} is now ${e.target.value === 'admin' ? 'an admin' : 'a user'}`)}
                      className="h-8 rounded-md border bg-background px-2 text-sm disabled:opacity-60"
                    >
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {u.graphs} <span className="text-xs text-muted-foreground">· {formatBytes(u.bytes)}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    {admin ? (
                      <span className="text-muted-foreground">No limit</span>
                    ) : (
                      <LimitInput
                        key={u.graphLimit ?? 'default'}
                        value={u.graphLimit}
                        placeholder={`${defaultLimit} (default)`}
                        onSave={(v) => void patch(u.id, { graphLimit: v }, v === null ? `${u.email}: default limit` : `${u.email}: up to ${v} cloud graphs`)}
                      />
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{u.lastSave ? relativeTime(u.lastSave) : '—'}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{relativeTime(new Date(u.createdAt).getTime())}</td>
                  <td className="px-2 py-2.5">
                    <Button variant="ghost" size="icon-sm" aria-label={`Set a password for ${u.email}`} title="Set password" onClick={() => setPasswordFor(u)}>
                      <KeyRound />
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {shown.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No users match “{query}”.</p> : null}
      </div>
      {passwordFor ? <SetPasswordDialog user={passwordFor} self={passwordFor.id === selfId} onClose={() => setPasswordFor(null)} /> : null}
    </section>
  )
}

/** A readable random password: four groups of letters and digits. */
function randomPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => abc[b % abc.length])
    .join('')
    .replace(/(.{4})(?!$)/g, '$1-')
}

/** Give a user a new password (e.g. they forgot theirs) and pass it on to them yourself. */
function SetPasswordDialog({ user, self, onClose }: { user: UserRow; self: boolean; onClose: () => void }) {
  const [password, setPassword] = useState(randomPassword)
  const [signOut, setSignOut] = useState(!self)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [copied, setCopied] = useState(false)

  const save = async () => {
    if (password.length < 8) {
      toast.error('Use at least 8 characters')
      return
    }
    setBusy(true)
    const r = await authClient.admin.setUserPassword({ userId: user.id, newPassword: password })
    if (!r.error && signOut && !self) await authClient.admin.revokeUserSessions({ userId: user.id })
    setBusy(false)
    if (r.error) toast.error(authMessage(r.error))
    else setDone(true)
  }
  const copy = () => {
    void navigator.clipboard.writeText(password)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{done ? 'Password set' : 'Set a password'}</DialogTitle>
          <DialogDescription>
            {done
              ? `${user.email} can sign in with this password now. Send it to them; it isn’t shown again.`
              : `For ${user.email}, e.g. when they forgot theirs. Works for GitHub-only accounts too.`}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (done) onClose()
            else void save()
          }}
        >
          <div className="flex gap-1">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} readOnly={done} className="font-mono" autoFocus />
            {done ? null : (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Generate another"
                title="Generate another"
                onClick={() => setPassword(randomPassword())}
              >
                <Dices />
              </Button>
            )}
            <Button type="button" variant="outline" size="icon" aria-label="Copy" onClick={copy}>
              {copied ? <Check /> : <Copy />}
            </Button>
          </div>
          {done || self ? null : (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={signOut} onCheckedChange={(v) => setSignOut(!!v)} />
              Sign them out on all devices
            </label>
          )}
          <Button type="submit" className="self-end" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : null} {done ? 'Done' : 'Set password'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** A user's own cloud-graph limit; empty = the default. Saves on Enter or blur. */
function LimitInput({ value, placeholder, onSave }: { value: number | null; placeholder: string; onSave: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value))
  const commit = () => {
    const t = text.trim()
    const next = t === '' ? null : Number(t)
    if (next !== null && (!Number.isInteger(next) || next < 0)) {
      toast.error('The limit must be a whole number ≥ 0')
      setText(value === null ? '' : String(value))
      return
    }
    if (next !== value) onSave(next)
  }
  return (
    <Input
      inputMode="numeric"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setText(value === null ? '' : String(value))
          e.currentTarget.blur()
        }
      }}
      className="h-8 w-32"
    />
  )
}
