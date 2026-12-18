// Home screen (/): every graph saved in this browser as a card with a picture,
// plus "new", import/export and examples to start from.

import { memo, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  HardDrive,
  HardDriveDownload,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { useCloud } from '@/state/cloud'
import {
  createGraph,
  duplicateGraph,
  exportAll,
  exportGraph,
  moveGraph,
  openGraph,
  relativeTime,
  renameGraph,
  useGraphList,
  type GraphEntry,
} from '@/state/documents'
import { EXAMPLES, type Example } from '@/state/examples'
import { deserialize, freeName } from '@/state/persist'
import { graphPath, isPlainClick } from '@/state/router'
import { makeLines, type Doc } from '@/state/store'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { AppHeader, AppLink } from './AppHeader'
import { deleteWithUndo, InlineName, NewGraphDialog, useImport } from './graphActions'
import { GraphThumb } from './GraphThumb'

type Sort = 'recent' | 'name'
type Filter = 'all' | 'local' | 'cloud'

export function Home() {
  const local = useGraphList()
  const cloud = useCloud((s) => s.graphs)
  const me = useCloud((s) => s.me)
  const signedIn = useCloud((s) => s.signedIn)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [filter, setFilter] = useState<Filter>('all')
  const [newOpen, setNewOpen] = useState(false)
  const importer = useImport({ openSingle: false })

  useEffect(() => {
    document.title = 'Vec'
  }, [])

  // Both lists, merged; the cloud part only once it has loaded (or when signed out).
  const list = useMemo<GraphEntry[] | null>(() => {
    if (!local || (signedIn && !cloud)) return null
    const entries: GraphEntry[] = [
      ...local.map((r) => ({ ...r, where: 'local' as const })),
      ...(cloud ?? []).map((g) => ({
        id: g.id,
        name: g.name,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
        data: g.data,
        where: 'cloud' as const,
      })),
    ]
    return entries.sort((a, b) => b.updatedAt - a.updatedAt)
  }, [local, cloud, signedIn])

  const q = query.trim().toLowerCase()
  const shown = useMemo(() => {
    if (!list) return []
    let hits = filter === 'all' ? list : list.filter((r) => r.where === filter)
    if (q) hits = hits.filter((r) => r.name.toLowerCase().includes(q) || r.data.l.some((l) => l.t.toLowerCase().includes(q)))
    return sort === 'name' ? [...hits].sort((a, b) => a.name.localeCompare(b.name)) : hits
  }, [list, q, sort, filter])

  const empty = list !== null && list.length === 0
  const localCount = local?.length ?? 0
  const cloudCount = cloud?.length ?? 0

  return (
    <div className="min-h-dvh">
      <AppHeader />

      <main className="mx-auto max-w-6xl px-5 pt-10 pb-24 sm:px-8">
        {list === null ? null : empty ? (
          <Welcome onNew={() => setNewOpen(true)} onImport={importer.choose} />
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-end gap-3">
              <div className="mr-auto">
                <h1 className="text-2xl font-semibold tracking-tight">Your graphs</h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <HardDrive className="size-3.5" /> {localCount} in this browser
                  </span>
                  {me ? (
                    <span className="flex items-center gap-1.5">
                      <Cloud className="size-3.5" /> {cloudCount}
                      {me.graphLimit !== null ? ` of ${me.graphLimit}` : ''} in the cloud
                    </span>
                  ) : signedIn ? null : (
                    <AppLink to="/login" className="flex items-center gap-1.5 underline-offset-2 hover:text-foreground hover:underline">
                      <Cloud className="size-3.5" /> Sign in for cloud graphs
                    </AppLink>
                  )}
                </p>
              </div>
              {me ? (
                <ToggleGroup
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={[filter]}
                  onValueChange={(v: unknown[]) => v[0] && setFilter(v[0] as Filter)}
                  className="h-8"
                >
                  <ToggleGroupItem value="all" className="h-8 px-2.5 text-xs">
                    All
                  </ToggleGroupItem>
                  <ToggleGroupItem value="local" className="h-8 px-2.5 text-xs" aria-label="This browser">
                    <HardDrive /> Browser
                  </ToggleGroupItem>
                  <ToggleGroupItem value="cloud" className="h-8 px-2.5 text-xs" aria-label="Cloud">
                    <Cloud /> Cloud
                  </ToggleGroupItem>
                </ToggleGroup>
              ) : null}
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

            {me?.serverFull ? (
              <p className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
                <TriangleAlert className="size-4 shrink-0 text-amber-500" /> {me.serverFull}
              </p>
            ) : null}
            {shown.length === 0 ? (
              <p className="rounded-xl border border-dashed py-16 text-center text-sm text-muted-foreground">
                {q ? `Nothing matches “${query}”.` : filter === 'cloud' ? 'No cloud graphs yet — move one here from its ⋯ menu.' : 'Nothing here yet.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {shown.map((r) => (
                  <GraphCard key={r.id} rec={r} canCloud={!!me} />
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

const exampleDoc = (ex: Example): Doc => ({
  lines: makeLines(ex.lines),
  angle: 'deg',
  view: 'auto',
  projection: 'persp',
  coords: 'z-up',
})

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

const GraphCard = memo(function GraphCard({ rec, canCloud }: { rec: GraphEntry; canCloud: boolean }) {
  const [renaming, setRenaming] = useState(false)
  const cloud = rec.where === 'cloud'
  const move = async () => {
    try {
      await moveGraph(rec.id, cloud ? 'local' : 'cloud')
      toast.success(cloud ? `“${rec.name}” is now in this browser` : `“${rec.name}” is now in the cloud`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  // Re-evaluated only when this graph changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const doc = useMemo(() => deserialize(rec.data), [rec.id, rec.updatedAt])
  const count = rec.data.l.filter((l) => l.k !== 'g' && l.t.trim()).length
  const href = graphPath(rec.id)

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div />}
        className="group relative flex flex-col overflow-hidden rounded-xl border bg-card transition hover:border-foreground/25 hover:shadow-sm focus-within:border-foreground/25"
      >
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
        <span
          className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 rounded-md border bg-background/85 px-1.5 py-0.5 text-[11px] text-muted-foreground backdrop-blur"
          title={cloud ? 'Saved in your account' : 'Saved in this browser'}
        >
          {cloud ? <Cloud className="size-3" /> : <HardDrive className="size-3" />}
          {cloud ? 'Cloud' : 'Browser'}
        </span>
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
                  className={cn(
                    'shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100',
                  )}
                />
              }
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <CardMenuItems kind="dropdown" rec={rec} canCloud={canCloud} onRename={() => setRenaming(true)} onMove={move} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <CardMenuItems kind="context" rec={rec} canCloud={canCloud} onRename={() => setRenaming(true)} onMove={move} />
      </ContextMenuContent>
    </ContextMenu>
  )
})

const MENU = {
  dropdown: { Item: DropdownMenuItem, Separator: DropdownMenuSeparator },
  context: { Item: ContextMenuItem, Separator: ContextMenuSeparator },
}

/** A graph card's actions: the ⋯ button's menu and the right-click menu show the same items. */
function CardMenuItems({
  kind,
  rec,
  canCloud,
  onRename,
  onMove,
}: {
  kind: keyof typeof MENU
  rec: GraphEntry
  canCloud: boolean
  onRename: () => void
  onMove: () => void
}) {
  const { Item: DropdownMenuItem, Separator: DropdownMenuSeparator } = MENU[kind]
  const cloud = rec.where === 'cloud'
  const href = graphPath(rec.id)
  return (
    <>
      <DropdownMenuItem onClick={() => openGraph(rec.id)}>
        <ArrowUpRight /> Open
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => window.open(href, '_blank')}>
        <ExternalLink /> Open in new tab
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={onRename}>
        <Pencil /> Rename
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={async () => {
          try {
            await duplicateGraph(rec.id, false)
            toast.success(`Duplicated “${rec.name}”`)
          } catch (err) {
            toast.error((err as Error).message)
          }
        }}
      >
        <Copy /> Duplicate
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => exportGraph(rec.id)}>
        <Download /> Export to file
      </DropdownMenuItem>
      {cloud ? (
        <DropdownMenuItem onClick={onMove}>
          <HardDriveDownload /> Move to this browser
        </DropdownMenuItem>
      ) : canCloud ? (
        <DropdownMenuItem onClick={onMove}>
          <CloudUpload /> Move to cloud
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={() => deleteWithUndo(rec.id)}>
        <Trash2 /> Delete
      </DropdownMenuItem>
    </>
  )
}
