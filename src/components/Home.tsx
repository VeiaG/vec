// Home screen (/): every graph saved in this browser as a card with a picture,
// plus "new", import/export and examples to start from.

import { memo, useEffect, useMemo, useState } from 'react'
import { useTheme } from 'next-themes'
import {
  ArrowUpRight,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  GraduationCap,
  HardDrive,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import {
  createGraph,
  duplicateGraph,
  exportAll,
  exportGraph,
  openGraph,
  relativeTime,
  renameGraph,
  useGraphList,
  type GraphRecord,
} from '@/state/documents'
import { EXAMPLES, type Example } from '@/state/examples'
import { deserialize, freeName } from '@/state/persist'
import { graphPath, isPlainClick } from '@/state/router'
import { makeLines, type Doc } from '@/state/store'
import { deleteWithUndo, InlineName, NewGraphDialog, useImport } from './graphActions'
import { GraphThumb } from './GraphThumb'

type Sort = 'recent' | 'name'

export function Home() {
  const list = useGraphList()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [newOpen, setNewOpen] = useState(false)
  const importer = useImport({ openSingle: false })

  useEffect(() => {
    document.title = 'Vec'
  }, [])

  const q = query.trim().toLowerCase()
  const shown = useMemo(() => {
    if (!list) return []
    const hits = q ? list.filter((r) => r.name.toLowerCase().includes(q) || r.data.l.some((l) => l.t.toLowerCase().includes(q))) : list
    return sort === 'name' ? [...hits].sort((a, b) => a.name.localeCompare(b.name)) : hits
  }, [list, q, sort])

  const empty = list !== null && list.length === 0

  return (
    <div className="min-h-dvh">
      <HomeHeader />

      <main className="mx-auto max-w-6xl px-5 pt-10 pb-24 sm:px-8">
        {list === null ? null : empty ? (
          <Welcome onNew={() => setNewOpen(true)} onImport={importer.choose} />
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-end gap-3">
              <div className="mr-auto">
                <h1 className="text-2xl font-semibold tracking-tight">Your graphs</h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <HardDrive className="size-3.5" />
                  {list.length} {list.length === 1 ? 'graph' : 'graphs'} saved in this browser
                </p>
              </div>
              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search names and definitions" className="pl-8" />
              </div>
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[sort]}
                onValueChange={(v: unknown[]) => v[0] && setSort(v[0] as Sort)}
                className="h-8"
              >
                <ToggleGroupItem value="recent" className="h-8 px-2.5 text-xs">
                  Recent
                </ToggleGroupItem>
                <ToggleGroupItem value="name" className="h-8 px-2.5 text-xs">
                  A–Z
                </ToggleGroupItem>
              </ToggleGroup>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More" />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={importer.choose}>
                    <Upload /> Import from file…
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={async () => {
                      const n = await exportAll()
                      toast.success(`Exported ${n} ${n === 1 ? 'graph' : 'graphs'}`)
                    }}
                  >
                    <Download /> Export all graphs
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button onClick={() => setNewOpen(true)}>
                <Plus /> New graph
              </Button>
            </div>

            {shown.length === 0 ? (
              <p className="rounded-xl border border-dashed py-16 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {shown.map((r) => (
                  <GraphCard key={r.id} rec={r} />
                ))}
              </div>
            )}

            <Examples className="mt-16" />
          </>
        )}
      </main>

      {importer.input}
      <NewGraphDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  )
}

function HomeHeader() {
  return (
    <header className="sticky top-0 z-20 h-14 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-full max-w-6xl items-center gap-2 px-5 sm:px-8">
        <a href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <img src="/favicon.svg" alt="" className="size-6" />
          Vec
        </a>
        <span className="ml-auto" />
        <a href="/docs" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <GraduationCap /> Docs
        </a>
        <ThemeButton />
      </div>
    </header>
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

/** First visit: what Vec is, and ways to start. */
function Welcome({ onNew, onImport }: { onNew: () => void; onImport: () => void }) {
  return (
    <>
      <section className="flex flex-col items-center py-12 text-center">
        <img src="/favicon.svg" alt="" className="size-16" />
        <h1 className="mt-5 text-4xl font-semibold tracking-tight">Vec</h1>
        <p className="mt-3 max-w-md text-lg leading-7 text-muted-foreground">
          A sketchpad for vectors and linear algebra. Write definitions, get a live 2D or 3D picture.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Button size="lg" onClick={onNew}>
            <FilePlus2 /> New graph
          </Button>
          <Button size="lg" variant="outline" onClick={onImport}>
            <Upload /> Import
          </Button>
          <a href="/docs" className={buttonVariants({ size: 'lg', variant: 'ghost' })}>
            Read the docs <ArrowUpRight />
          </a>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Graphs are saved in this browser. Nothing is sent anywhere.</p>
      </section>
      <Examples className="mt-6" />
    </>
  )
}

const exampleDoc = (ex: Example): Doc => ({ lines: makeLines(ex.lines), angle: 'deg', view: 'auto', projection: 'persp' })

function Examples({ className }: { className?: string }) {
  const docs = useMemo(() => EXAMPLES.map(exampleDoc), [])
  return (
    <section className={className}>
      <h2 className="text-lg font-semibold tracking-tight">Start from an example</h2>
      <p className="mt-1 text-sm text-muted-foreground">Opens a copy you can change freely.</p>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {EXAMPLES.map((ex, i) => (
          <button
            key={ex.title}
            type="button"
            onClick={async () => createGraph(await freeName(ex.title), ex.lines)}
            className="group overflow-hidden rounded-lg border bg-card text-left transition hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <div className="aspect-[4/3] border-b bg-muted/30">
              <GraphThumb doc={docs[i]} className="min-h-0" />
            </div>
            <div className="truncate px-2.5 py-2 text-xs font-medium">{ex.title}</div>
          </button>
        ))}
      </div>
    </section>
  )
}

const GraphCard = memo(function GraphCard({ rec }: { rec: GraphRecord }) {
  const [renaming, setRenaming] = useState(false)
  // Re-evaluated only when this graph changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const doc = useMemo(() => deserialize(rec.data), [rec.id, rec.updatedAt])
  const count = rec.data.l.filter((l) => l.k !== 'g' && l.t.trim()).length
  const href = graphPath(rec.id)

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl border bg-card transition hover:border-foreground/25 hover:shadow-sm focus-within:border-foreground/25">
      <a
        href={href}
        onClick={(e) => {
          if (!isPlainClick(e)) return
          e.preventDefault()
          openGraph(rec.id)
        }}
        className="block aspect-[16/10] border-b bg-muted/30 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        aria-label={`Open ${rec.name}`}
      >
        {doc ? <GraphThumb doc={doc} className="min-h-0" /> : null}
      </a>
      <div className="flex items-center gap-2 py-2 pr-1.5 pl-3">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <InlineName
              value={rec.name}
              className="h-7 text-sm font-medium"
              onDone={(name) => {
                setRenaming(false)
                if (name !== null) void renameGraph(rec.id, name)
              }}
            />
          ) : (
            <div className="truncate text-sm font-medium" onDoubleClick={() => setRenaming(true)} title={rec.name}>
              {rec.name}
            </div>
          )}
          <div className="truncate text-xs text-muted-foreground">
            {relativeTime(rec.updatedAt)} · {count} {count === 1 ? 'line' : 'lines'}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Graph actions"
                className={cn('shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100')}
              />
            }
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => openGraph(rec.id)}>
              <ArrowUpRight /> Open
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => window.open(href, '_blank')}>
              <ExternalLink /> Open in new tab
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setRenaming(true)}>
              <Pencil /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={async () => {
                await duplicateGraph(rec.id, false)
                toast.success(`Duplicated “${rec.name}”`)
              }}
            >
              <Copy /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => exportGraph(rec.id)}>
              <Download /> Export to file
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => deleteWithUndo(rec.id)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
})
