// Documentation layout: header, a sticky table of contents with search, and
// the content column. Each top-level section is its own page at /docs/<page>;
// a section within it is the hash: /docs/<page>#<section>. In-page links are
// plain `#<anchor>` hrefs: a click handler turns them into the canonical URL.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTheme } from 'next-themes'
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, Moon, Search, Sun } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import { Angles, Cloud, Functions, GettingStarted, Keyboard, ReferenceIntro, Syntax, Types, Viewport } from './Guide'
import { Kbd } from './prose'
import { Reference } from './Reference'
import { PAGES, pageOf, TOC, type TocEntry } from './toc'
import { GitHubLink } from '@/components/GitHubLink'

const PLAYGROUND = '/'
const DOCS = '/docs'

const PAGE_CONTENT: Record<string, () => ReactNode> = {
  'getting-started': () => (
    <>
      <Hero />
      <GettingStarted />
    </>
  ),
  syntax: () => <Syntax />,
  types: () => <Types />,
  functions: () => <Functions />,
  angles: () => <Angles />,
  reference: () => (
    <section>
      <ReferenceIntro />
      <Reference />
    </section>
  ),
  viewport: () => <Viewport />,
  cloud: () => <Cloud />,
  keyboard: () => <Keyboard />,
}

/** The anchor the URL points at: the section in the hash, else the page in the path. */
function currentAnchor(): string {
  const hash = decodeURIComponent(location.hash.slice(1))
  if (hash) return hash
  const page = decodeURIComponent(location.pathname.slice(DOCS.length).replace(/^\/+|\/+$/g, ''))
  return page || PAGES[0].id
}

/** Canonical URL of an anchor: /docs/<page> for a page, /docs/<page>#<section> for a heading. */
function docsUrl(id: string): string {
  const page = pageOf(id)
  const base = page === PAGES[0].id ? DOCS : `${DOCS}/${page}`
  return page === id ? base : `${base}#${id}`
}

const NAV = 'vec-docs-nav'

/** Go to an anchor (a page id or a heading on any page); adds a history entry so Back works. */
function go(id: string) {
  if (currentAnchor() === id) scrollToAnchor(id, true)
  else {
    history.pushState(null, '', docsUrl(id))
    dispatchEvent(new Event(NAV))
  }
}

function scrollToAnchor(id: string, smooth = false) {
  // A page id means "top of the page" (its first heading sits under the hero / at the top anyway).
  const el = PAGES.some((p) => p.id === id) ? null : document.getElementById(id)
  if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  else window.scrollTo({ top: 0 })
}

export function DocsApp() {
  const [query, setQuery] = useState('')
  const [anchor, setAnchor] = useState(currentAnchor)
  const page = pageOf(anchor)
  const active = useScrollSpy(page)

  useEffect(() => {
    const sync = () => {
      const a = currentAnchor()
      const url = docsUrl(a)
      if (location.pathname + location.hash !== url) history.replaceState(null, '', url)
      setAnchor(a)
    }
    // `#anchor` links anywhere in the docs go through go(), keeping URLs canonical.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element).closest?.('a')
      const href = a?.getAttribute('href')
      if (!href?.startsWith('#') || href.length < 2 || a?.target) return
      e.preventDefault()
      go(decodeURIComponent(href.slice(1)))
    }
    sync()
    addEventListener('popstate', sync)
    addEventListener('hashchange', sync)
    addEventListener(NAV, sync)
    document.addEventListener('click', onClick)
    return () => {
      removeEventListener('popstate', sync)
      removeEventListener('hashchange', sync)
      removeEventListener(NAV, sync)
      document.removeEventListener('click', onClick)
    }
  }, [])

  // The content is rendered by script, so scroll to the anchor ourselves once its page is in.
  useLayoutEffect(() => scrollToAnchor(anchor), [anchor])

  useEffect(() => {
    document.title = `${PAGES.find((p) => p.id === page)?.title ?? 'Docs'} · Vec docs`
  }, [page])

  const i = PAGES.findIndex((p) => p.id === page)
  const prev = PAGES[i - 1]
  const next = PAGES[i + 1]

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 h-14 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1400px] items-center gap-3 px-4">
          <a href={PLAYGROUND} className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-5" />
            Vec
          </a>
          <span className="text-muted-foreground">/</span>
          <span className="text-muted-foreground">Docs</span>
          <span className="ml-auto" />
          <a href={PLAYGROUND} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Open playground <ArrowUpRight />
          </a>
          <GitHubLink />
          <ThemeButton />
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px]">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-64 shrink-0 flex-col border-r lg:flex">
          <TocNav query={query} setQuery={setQuery} active={active} page={page} anchor={anchor} />
        </aside>

        <main className="min-w-0 flex-1 px-5 pt-10 pb-32 sm:px-8 lg:px-14">
          <div className="mx-auto max-w-3xl">
            {PAGE_CONTENT[page]?.()}
            <nav className="mt-20 grid grid-cols-2 gap-3 border-t pt-6">
              {prev ? <PageLink to={prev} dir="prev" /> : <span />}
              {next ? <PageLink to={next} dir="next" /> : null}
            </nav>
          </div>
        </main>
      </div>
    </div>
  )
}

function PageLink({ to, dir }: { to: { id: string; title: string }; dir: 'prev' | 'next' }) {
  return (
    <a
      href={docsUrl(to.id)}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        go(to.id)
      }}
      className={cn(
        'group flex flex-col gap-0.5 rounded-lg border px-4 py-3 transition-colors hover:bg-muted/60',
        dir === 'next' && 'col-start-2 items-end text-right',
      )}
    >
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {dir === 'prev' ? <ArrowLeft className="size-3" /> : null}
        {dir === 'prev' ? 'Previous' : 'Next'}
        {dir === 'next' ? <ArrowRight className="size-3" /> : null}
      </span>
      <span className="font-medium">{to.title}</span>
    </a>
  )
}

function Hero() {
  return (
    <div className="mb-14">
      <h1 className="text-4xl font-semibold tracking-tight">Vec</h1>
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

/** Id of the last heading scrolled past the header (re-evaluated when the page changes). */
function useScrollSpy(page: string): string | null {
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
  }, [page])
  return active
}

function TocNav({
  query,
  setQuery,
  active,
  page,
  anchor,
}: {
  query: string
  setQuery: (q: string) => void
  active: string | null
  page: string
  anchor: string
}) {
  const input = useRef<HTMLInputElement>(null)
  // Expanded groups (pages, and function groups of the reference). The current page and the group
  // of the anchor you navigated to open by themselves; nothing collapses on its own.
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  useEffect(() => {
    const group = PARENT.get(anchor)
    setOpen((o) => new Set([...o, page, ...(group ? [group] : [])]))
  }, [page, anchor])
  const nav = useRef<HTMLElement>(null)
  const q = query.trim().toLowerCase()

  // With a query: matching entries from every page (functions match on name, signature and description).
  // Without: all pages, with the current page's headings expanded.
  const entries = useMemo<TocEntry[]>(() => (q ? TOC.filter((e) => e.search.includes(q)) : []), [q])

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

  // On a page change, bring the page's entry into the TOC's view. Scrolling the content never
  // moves the TOC, so it stays where you left it.
  useEffect(() => {
    const box = nav.current
    const el = box?.querySelector<HTMLElement>(`[data-id="${page}"]`)
    if (!box || !el) return
    const top = el.offsetTop - box.offsetTop
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 80) box.scrollTo({ top: top - 8 })
  }, [page])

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
              if (e.key === 'Enter' && entries[0]) go(entries[0].id)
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
        {q ? (
          <>
            {entries.length === 0 ? <p className="px-2 py-1.5 text-muted-foreground">Nothing matches “{query}”.</p> : null}
            {entries.map((e) => (
              <TocLink key={e.id} e={e} current={active === e.id} pageLabel={e.page !== page && e.level > 1} />
            ))}
          </>
        ) : (
          TREE.map((node) => (
            <TocGroup key={node.entry.id} node={node} open={open} toggle={toggle} active={active} page={page} />
          ))
        )}
      </nav>
    </>
  )
}

// ── TOC tree: pages → headings → (reference only) functions ──

interface TocNode {
  entry: TocEntry
  children: TocNode[]
}

const TREE: TocNode[] = (() => {
  const roots: TocNode[] = []
  for (const e of TOC) {
    const node = { entry: e, children: [] }
    if (e.level === 1) roots.push(node)
    else if (e.level === 2) roots.at(-1)!.children.push(node)
    else roots.at(-1)!.children.at(-1)!.children.push(node)
  }
  return roots
})()

/** Id of the group a function entry sits in. */
const PARENT = new Map(TREE.flatMap((p) => p.children.flatMap((g) => g.children.map((f) => [f.entry.id, g.entry.id] as const))))

const ENTRY_CLASS: Record<TocEntry['level'], string> = {
  1: 'font-medium text-foreground',
  2: 'text-muted-foreground',
  3: 'py-0.5 font-mono text-[12.5px] text-muted-foreground',
}

function TocLink({ e, current, pageLabel, className }: { e: TocEntry; current: boolean; pageLabel?: boolean; className?: string }) {
  return (
    <a
      href={docsUrl(e.id)}
      data-id={e.id}
      data-page={PAGES.find((p) => p.id === e.page)?.title}
      onClick={(ev) => {
        ev.preventDefault()
        go(e.id)
      }}
      className={cn(
        'block min-w-0 flex-1 truncate rounded-md px-2 py-1 transition-colors hover:bg-muted hover:text-foreground',
        ENTRY_CLASS[e.level],
        current && 'bg-muted text-foreground',
        pageLabel && 'after:ml-1.5 after:text-[11px] after:text-muted-foreground/70 after:content-[attr(data-page)]',
        className,
      )}
    >
      {e.title}
    </a>
  )
}

/** One entry with a chevron that expands its children without navigating. */
function TocGroup({
  node,
  open,
  toggle,
  active,
  page,
}: {
  node: TocNode
  open: Set<string>
  toggle: (id: string) => void
  active: string | null
  page: string
}) {
  const { entry, children } = node
  const isOpen = open.has(entry.id)
  const current = active === entry.id || (entry.level === 1 && entry.id === page)
  if (!children.length) {
    return (
      <div className={cn('flex', entry.level === 1 && 'mt-1 pl-5', entry.level === 2 && 'pl-5')}>
        <TocLink e={entry} current={current} />
      </div>
    )
  }
  return (
    <Collapsible open={isOpen} onOpenChange={() => toggle(entry.id)} className={cn(entry.level === 1 && 'mt-1')}>
      <div className="flex items-center">
        <CollapsibleTrigger
          aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${entry.title}`}
          className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronRight className={cn('size-3.5 transition-transform duration-150', isOpen && 'rotate-90')} />
        </CollapsibleTrigger>
        <TocLink e={entry} current={current} />
      </div>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-150 ease-out data-ending-style:h-0 data-starting-style:h-0">
        <div className={cn('pb-1', entry.level === 1 ? 'pl-3' : 'pl-4')}>
          {children.map((c) => (
            <TocGroup key={c.entry.id} node={c} open={open} toggle={toggle} active={active} page={page} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
