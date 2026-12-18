import { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  GraduationCap,
  Pencil,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  createGraph,
  deleteGraph,
  duplicateGraph,
  exportGraph,
  importGraph,
  openGraph,
  relativeTime,
  renameGraph,
  useGraphList,
  type GraphRecord,
} from '@/state/documents'
import { EXAMPLES } from '@/state/examples'
import { freeName } from '@/state/persist'
import { useStore } from '@/state/store'
import { cn } from '@/lib/utils'

/** The graph name in the header: a menu for managing saved graphs, renamable in place. */
export function GraphMenu() {
  const docId = useStore((s) => s.docId)
  const docName = useStore((s) => s.docName)
  const [renaming, setRenaming] = useState(false)
  const [browserOpen, setBrowserOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [toDelete, setToDelete] = useState<{ id: string; name: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const recent = useGraphList().filter((r) => r.id !== docId).slice(0, 5)

  if (renaming) {
    return (
      <InlineName
        value={docName}
        className="mr-auto h-7 max-w-44 text-sm font-semibold"
        onDone={(name) => {
          setRenaming(false)
          if (name !== null) renameGraph(docId, name)
        }}
      />
    )
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto -ml-1.5 max-w-48 min-w-0 justify-start gap-1 px-1.5 text-sm font-semibold"
              onDoubleClick={() => setRenaming(true)}
            />
          }
        >
          <span className="truncate">{docName || 'Untitled'}</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-60" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Vector Playground</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setNewOpen(true)}>
              <FilePlus2 /> New graph…
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setBrowserOpen(true)}>
              <FolderOpen /> All graphs…
            </DropdownMenuItem>
          </DropdownMenuGroup>

          {recent.length ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Recent</DropdownMenuLabel>
                {recent.map((r) => (
                  <DropdownMenuItem key={r.id} onClick={() => openGraph(r.id)}>
                    <span className="truncate">{r.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{relativeTime(r.updatedAt)}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          ) : null}

          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => duplicateGraph(docId)}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => exportGraph()}>
            <Download /> Export to file
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => fileRef.current?.click()}>
            <Upload /> Import from file…
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <BookOpen /> Examples
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-56">
              {EXAMPLES.map((ex) => (
                <DropdownMenuItem key={ex.title} onClick={async () => createGraph(await freeName(ex.title), ex.lines)}>
                  {ex.title}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onClick={() => window.open('/docs.html', '_blank')}>
            <GraduationCap /> Documentation
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setToDelete({ id: docId, name: docName })}>
            <Trash2 /> Delete graph…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            await importGraph(f)
            toast.success(`Imported “${f.name}”`)
          } catch (err) {
            toast.error((err as Error).message)
          }
        }}
      />

      <NewGraphDialog open={newOpen} onOpenChange={setNewOpen} />
      <GraphBrowser
        open={browserOpen}
        onOpenChange={setBrowserOpen}
        onNew={() => setNewOpen(true)}
        onDelete={(r) => setToDelete({ id: r.id, name: r.name })}
      />
      <DeleteGraphDialog target={toDelete} onClose={() => setToDelete(null)} />
    </>
  )
}

/** Text field that commits on Enter / blur and cancels on Escape (onDone(null)). */
function InlineName({
  value,
  onDone,
  className,
}: {
  value: string
  onDone: (v: string | null) => void
  className?: string
}) {
  const [text, setText] = useState(value)
  const done = useRef(false)
  const finish = (v: string | null) => {
    if (done.current) return
    done.current = true
    onDone(v)
  }
  return (
    <Input
      autoFocus
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(text)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(text)
        if (e.key === 'Escape') finish(null)
      }}
      className={className}
    />
  )
}

function NewGraphDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    // The default name arrives asynchronously; select it once it's in so typing replaces it.
    freeName('Untitled').then((n) => {
      setName(n)
      requestAnimationFrame(() => inputRef.current?.select())
    })
  }, [open])
  const create = async () => {
    onOpenChange(false)
    await createGraph(name)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New graph</DialogTitle>
          <DialogDescription>Starts empty. The current graph is saved automatically.</DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            create()
          }}
        >
          <Input ref={inputRef} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
          <Button type="submit">Create</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteGraphDialog({ target, onClose }: { target: { id: string; name: string } | null; onClose: () => void }) {
  return (
    <AlertDialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{target?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>The graph is removed from this browser. This can’t be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={async () => {
              const t = target
              onClose()
              if (t) await deleteGraph(t.id)
            }}
          >
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Searchable list of every saved graph with open / rename / duplicate / delete. */
function GraphBrowser({
  open,
  onOpenChange,
  onNew,
  onDelete,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onNew: () => void
  onDelete: (r: GraphRecord) => void
}) {
  const docId = useStore((s) => s.docId)
  const list = useGraphList(open)
  const [query, setQuery] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const q = query.trim().toLowerCase()
  const shown = q
    ? list.filter((r) => r.name.toLowerCase().includes(q) || r.data.l.some((l) => l.t.toLowerCase().includes(q)))
    : list

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Your graphs</DialogTitle>
          <DialogDescription>Saved in this browser (IndexedDB). Double-click a name to rename.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search names and definitions" className="pl-8" />
          </div>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false)
              onNew()
            }}
          >
            <FilePlus2 /> New
          </Button>
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto">
          {shown.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nothing found.</p> : null}
          {shown.map((r) => {
            const preview = r.data.l
              .map((l) => l.t.trim())
              .filter(Boolean)
              .slice(0, 3)
            const count = r.data.l.filter((l) => l.t.trim()).length
            return (
              <div
                key={r.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (renamingId) return
                  openGraph(r.id)
                  onOpenChange(false)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !renamingId) {
                    openGraph(r.id)
                    onOpenChange(false)
                  }
                }}
                className={cn(
                  'group flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 outline-none hover:bg-muted/60 focus-visible:bg-muted/60',
                  r.id === docId && 'bg-muted/40',
                )}
              >
                <div className="flex gap-0.5 pt-1">
                  {r.data.l.slice(0, 4).map((l, i) => (
                    <span key={i} className="size-2 rounded-full" style={{ background: l.c }} />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    {renamingId === r.id ? (
                      <InlineName
                        value={r.name}
                        className="h-7 text-sm font-medium"
                        onDone={(name) => {
                          setRenamingId(null)
                          if (name !== null) renameGraph(r.id, name)
                        }}
                      />
                    ) : (
                      <span
                        className="truncate text-sm font-medium"
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                          setRenamingId(r.id)
                        }}
                      >
                        {r.id === docId ? (useStore.getState().docName || r.name) : r.name}
                      </span>
                    )}
                    {r.id === docId ? <span className="shrink-0 text-[10px] text-muted-foreground uppercase">open</span> : null}
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {relativeTime(r.updatedAt)} · {count} line{count === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{preview.join('   ') || 'empty'}</div>
                </div>
                <div className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    title="Rename"
                    onClick={(e) => {
                      e.stopPropagation()
                      setRenamingId(r.id)
                    }}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    title="Duplicate"
                    onClick={(e) => {
                      e.stopPropagation()
                      duplicateGraph(r.id)
                    }}
                  >
                    <Copy />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    title="Delete"
                    className="hover:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDelete(r)
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
