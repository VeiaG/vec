// Documentation page layout: header, a sticky table of contents with search,
// and the content column.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { ArrowUpRight, Moon, Search, Sun } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Angles, Functions, GettingStarted, Keyboard, ReferenceIntro, Syntax, Types, Viewport } from './Guide'
import { Kbd } from './prose'
import { Reference } from './Reference'
import { TOC, type TocEntry } from './toc'

const PLAYGROUND = import.meta.env.BASE_URL

export function DocsApp() {
  const [query, setQuery] = useState('')
  const active = useScrollSpy()

  // The content is rendered by script, so the browser can't jump to #anchor on load by itself.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1))
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }, [])

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 h-14 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1400px] items-center gap-3 px-4">
          <a href={PLAYGROUND} className="flex items-center gap-2 font-semibold tracking-tight">
            <img src={`${PLAYGROUND}favicon.svg`} alt="" className="size-5" />
            Vector Playground
          </a>
          <span className="text-muted-foreground">/</span>
          <span className="text-muted-foreground">Docs</span>
          <span className="ml-auto" />
          <a href={PLAYGROUND} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Open playground <ArrowUpRight />
          </a>
          <ThemeButton />
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px]">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-64 shrink-0 flex-col border-r lg:flex">
          <TocNav query={query} setQuery={setQuery} active={active} />
        </aside>

        <main className="min-w-0 flex-1 px-5 pt-10 pb-32 sm:px-8 lg:px-14">
          <div className="mx-auto max-w-3xl">
            <Hero />
            <GettingStarted />
            <Syntax />
            <Types />
            <Functions />
            <Angles />
            <section>
              <ReferenceIntro />
              <Reference />
            </section>
            <Viewport />
            <Keyboard />
          </div>
        </main>
      </div>
    </div>
  )
}

function Hero() {
  return (
    <div className="mb-14">
      <h1 className="text-4xl font-semibold tracking-tight">Vector Playground</h1>
      <p className="mt-3 text-lg leading-8 text-muted-foreground">
        A Desmos-style sketchpad for vectors and linear algebra: write definitions, get a live 2D or 3D picture. This page covers the
        language, every built-in function, and the viewport.
      </p>
    </div>
  )
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  return (
    <Button variant="ghost" size="icon-sm" aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}

/** Id of the last heading scrolled past the header. */
function useScrollSpy(): string | null {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      let id: string | null = null
      for (const el of document.querySelectorAll<HTMLElement>('[data-toc]')) {
        if (el.getBoundingClientRect().top > 96) break
        id = el.id
      }
      setActive(id)
    }
    const onScroll = () => (raf ||= requestAnimationFrame(update))
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [])
  return active
}

function jumpTo(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  history.replaceState(null, '', `#${id}`)
}

function TocNav({ query, setQuery, active }: { query: string; setQuery: (q: string) => void; active: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const nav = useRef<HTMLElement>(null)
  const q = query.trim().toLowerCase()

  // With a query: matching entries only (functions match on name, signature and description).
  const entries = useMemo<TocEntry[]>(() => (q ? TOC.filter((e) => e.search.includes(q)) : TOC), [q])

  // "/" focuses the search box, like many docs sites.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Keep the active entry visible inside the TOC's own scroll area (without scrolling the page).
  useEffect(() => {
    const box = nav.current
    const el = box?.querySelector<HTMLElement>(`[data-id="${active}"]`)
    if (!box || !el) return
    const top = el.offsetTop - box.offsetTop
    if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 60) {
      box.scrollTo({ top: top - box.clientHeight / 3 })
    }
  }, [active])

  return (
    <>
      <div className="p-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && entries[0]) jumpTo(entries[0].id)
              if (e.key === 'Escape') setQuery('')
            }}
            placeholder="Search functions…"
            aria-label="Search the documentation"
            className="h-8 w-full rounded-lg border border-input bg-transparent pr-8 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">
            <Kbd>/</Kbd>
          </span>
        </div>
      </div>
      <nav ref={nav} className="relative min-h-0 flex-1 overflow-y-auto px-3 pb-8 text-sm">
        {entries.length === 0 ? <p className="px-2 py-1.5 text-muted-foreground">Nothing matches “{query}”.</p> : null}
        {entries.map((e) => (
          <a
            key={e.id}
            href={`#${e.id}`}
            data-id={e.id}
            onClick={(ev) => {
              ev.preventDefault()
              jumpTo(e.id)
            }}
            className={cn(
              'block truncate rounded-md px-2 py-1 transition-colors hover:bg-muted hover:text-foreground',
              e.level === 1 && 'mt-3 font-medium text-foreground first:mt-0',
              e.level === 2 && 'pl-4 text-muted-foreground',
              e.level === 3 && 'py-0.5 pl-6 font-mono text-[12.5px] text-muted-foreground',
              active === e.id && 'bg-muted text-foreground',
            )}
          >
            {e.title}
          </a>
        ))}
      </nav>
    </>
  )
}
