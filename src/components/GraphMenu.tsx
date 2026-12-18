import { useState } from 'react'
import { toast } from 'sonner'
import {
  BookOpen,
  ChevronDown,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  FilePlus2,
  GraduationCap,
  HardDriveDownload,
  LayoutGrid,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isCloudId, useCloud, useCloudRoom } from '@/state/cloud'
import { createGraph, duplicateGraph, exportGraph, moveGraph, renameGraph } from '@/state/documents'
import { EXAMPLES } from '@/state/examples'
import { freeName } from '@/state/persist'
import { navigate } from '@/state/router'
import { useStore } from '@/state/store'
import { GitHubMark, REPO_URL } from './GitHubLink'
import { deleteWithUndo, InlineName, NewGraphDialog, useImport } from './graphActions'

/** The graph name in the editor header: actions on this graph, renamable in place. The list of graphs is on the home screen. */
export function GraphMenu() {
  const docId = useStore((s) => s.docId)
  const docName = useStore((s) => s.docName)
  const [renaming, setRenaming] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const importer = useImport({ openSingle: true })
  const cloud = isCloudId(docId)
  const signedIn = useCloud((s) => !!s.me)
  const room = useCloudRoom()
  const move = async () => {
    try {
      await moveGraph(docId, cloud ? 'local' : 'cloud')
      toast.success(cloud ? 'Moved to this browser' : 'Moved to the cloud')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  if (renaming) {
    return (
      <InlineName
        value={docName}
        className="mr-auto h-7 max-w-44 text-sm font-semibold"
        onDone={(name) => {
          setRenaming(false)
          if (name !== null) void renameGraph(docId, name)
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
              className="mr-auto -ml-1 max-w-48 min-w-0 justify-start gap-1 px-1.5 text-sm font-semibold"
              onDoubleClick={() => setRenaming(true)}
            />
          }
        >
          {cloud ? <Cloud className="size-3.5 shrink-0 opacity-60" aria-label="Cloud graph" /> : null}
          <span className="truncate">{docName || 'Untitled'}</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-60" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => navigate('/app')}>
              <LayoutGrid /> All graphs
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setNewOpen(true)}>
              <FilePlus2 /> New graph…
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <BookOpen /> New from example
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56">
                {EXAMPLES.map((ex) => (
                  <DropdownMenuItem key={ex.title} onClick={async () => createGraph(await freeName(ex.title), ex.lines)}>
                    {ex.title}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuGroup>

          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => duplicateGraph(docId).catch((err) => toast.error((err as Error).message))}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => exportGraph()}>
            <Download /> Export to file
          </DropdownMenuItem>
          {cloud ? (
            <DropdownMenuItem onClick={move}>
              <HardDriveDownload /> Move to this browser
            </DropdownMenuItem>
          ) : signedIn ? (
            <DropdownMenuItem onClick={move} disabled={!room.can} title={room.why}>
              <CloudUpload /> Move to cloud
              <span className="ml-auto text-xs text-muted-foreground">{room.label}</span>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onClick={importer.choose}>
            <Upload /> Import from file…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.open('/docs', '_blank')}>
            <GraduationCap /> Documentation
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.open(REPO_URL, '_blank', 'noreferrer')}>
            <GitHubMark /> Source on GitHub
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => deleteWithUndo(docId)}>
            <Trash2 /> Delete graph
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {importer.input}
      <NewGraphDialog open={newOpen} onOpenChange={setNewOpen} />
    </>
  )
}
