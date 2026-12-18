// Top bar of the home, account and admin screens: logo, docs, theme, and the account menu.

import type { ReactNode } from 'react'
import { useTheme } from 'next-themes'
import { GraduationCap, LogIn, LogOut, Moon, Shield, Sun, UserRound } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { authClient, useSession } from '@/lib/authClient'
import { useCloud } from '@/state/cloud'
import { isPlainClick, navigate } from '@/state/router'
import { GitHubLink } from './GitHubLink'

/** An <a> that navigates inside the app on a plain click. */
export function AppLink({ to, className, children, ...rest }: { to: string; className?: string; children: ReactNode; 'aria-label'?: string }) {
  return (
    <a
      href={to}
      className={className}
      onClick={(e) => {
        if (!isPlainClick(e)) return
        e.preventDefault()
        navigate(to)
      }}
      {...rest}
    >
      {children}
    </a>
  )
}

export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 h-14 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-full max-w-6xl items-center gap-2 px-5 sm:px-8">
        <AppLink to="/app" className="flex items-center gap-2 font-semibold tracking-tight">
          <img src="/favicon.svg" alt="" className="size-6" />
          Vec
        </AppLink>
        {children}
        <span className="ml-auto" />
        <a href="/docs" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <GraduationCap /> Docs
        </a>
        <GitHubLink />
        <ThemeButton />
        <AccountButton />
      </div>
    </header>
  )
}

export function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  return (
    <Button variant="ghost" size="icon-sm" aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}

export async function signOut() {
  await authClient.signOut()
  navigate('/app')
}

function AccountButton() {
  const { data: session, isPending } = useSession()
  const admin = useCloud((s) => s.me?.admin)
  if (isPending) return <span className="size-8" />
  if (!session) {
    return (
      <AppLink to="/login" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        <LogIn /> Sign in
      </AppLink>
    )
  }
  const { name, email } = session.user
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Account" />}>
        <Avatar name={name || email} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <div className="truncate text-sm font-medium text-foreground">{name || email}</div>
            {name ? <div className="truncate text-xs text-muted-foreground">{email}</div> : null}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate('/account')}>
          <UserRound /> Account
        </DropdownMenuItem>
        {admin ? (
          <DropdownMenuItem onClick={() => navigate('/admin')}>
            <Shield /> Admin
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const letter = (name.trim()[0] ?? '?').toUpperCase()
  // A stable hue per name.
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return (
    <span
      className={`flex size-7 items-center justify-center rounded-full text-xs font-semibold text-white ${className ?? ''}`}
      style={{ background: `oklch(0.6 0.15 ${h})` }}
    >
      {letter}
    </span>
  )
}

/** "12 KB", "1.4 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
