// Pieces shared by the home screen and the editor's graph menu.

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useCloud, useCloudRoom } from '@/state/cloud'
import { createGraph, deleteGraph, importFile, openGraph, readGraph, restoreGraph, type Where } from '@/state/documents'
import { freeName } from '@/state/persist'
import { Cloud, HardDrive } from 'lucide-react'

/** Text field that commits on Enter / blur and cancels on Escape (onDone(null)). */
export function InlineName({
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

/** Name a new empty graph and choose where it lives, then open it. */
export function NewGraphDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = useState('')
  const [where, setWhere] = useState<Where>('local')
  const signedIn = useCloud((s) => !!s.me)
  const room = useCloudRoom()
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    // The default name arrives asynchronously; select it once it's in so typing replaces it.
    freeName('Untitled').then((n) => {
      setName(n)
      requestAnimationFrame(() => inputRef.current?.select())
    })
  }, [open])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New graph</DialogTitle>
          <DialogDescription>Starts empty and saves as you type.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            onOpenChange(false)
            createGraph(name, undefined, undefined, where === 'cloud' && room.can ? 'cloud' : 'local').catch((err) =>
              toast.error((err as Error).message),
            )
          }}
        >
          <Input ref={inputRef} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
          {signedIn ? (
            <div className="flex flex-col gap-1.5">
              <ToggleGroup
                variant="outline"
                spacing={0}
                value={[room.can ? where : 'local']}
                onValueChange={(v: unknown[]) => v[0] && setWhere(v[0] as Where)}
                className="w-full"
              >
                <ToggleGroupItem value="local" className="flex-1">
                  <HardDrive /> This browser
                </ToggleGroupItem>
                <ToggleGroupItem value="cloud" className="flex-1" disabled={!room.can}>
                  <Cloud /> Cloud <span className="text-muted-foreground">· {room.label}</span>
                </ToggleGroupItem>
              </ToggleGroup>
              <p className="text-xs text-muted-foreground">
                {!room.can && room.why
                  ? room.why
                  : where === 'cloud'
                    ? 'Saved to your account: open it on any device, and AI agents can work on it.'
                    : 'Saved only in this browser — no limits.'}
              </p>
            </div>
          ) : null}
          <Button type="submit" className="self-end">
            Create
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Delete right away, with Undo in the toast. */
export async function deleteWithUndo(id: string) {
  const rec = await readGraph(id)
  if (!rec) return
  try {
    await deleteGraph(id)
  } catch (err) {
    toast.error((err as Error).message)
    return
  }
  toast(`Deleted “${rec.name}”`, {
    duration: 8000,
    action: { label: 'Undo', onClick: () => void restoreGraph(rec).catch((err) => toast.error((err as Error).message)) },
  })
}

/** A hidden file input for importing graph files, and a function that opens it. */
export function useImport({ openSingle }: { openSingle: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const input = (
    <input
      ref={ref}
      type="file"
      accept=".json,application/json"
      className="hidden"
      onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try {
          const ids = await importFile(f)
          toast.success(ids.length === 1 ? `Imported “${f.name}”` : `Imported ${ids.length} graphs`)
          if (openSingle && ids.length === 1) openGraph(ids[0])
        } catch (err) {
          toast.error((err as Error).message)
        }
      }}
    />
  )
  return { input, choose: () => ref.current?.click() }
}
