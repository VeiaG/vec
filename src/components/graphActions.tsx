// Pieces shared by the home screen and the editor's graph menu.

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getRecord } from '@/state/db'
import { createGraph, deleteGraph, importFile, openGraph, restoreGraph, type GraphRecord } from '@/state/documents'
import { freeName, type SDoc } from '@/state/persist'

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

/** Name a new empty graph, then open it. */
export function NewGraphDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New graph</DialogTitle>
          <DialogDescription>Starts empty and is saved in this browser as you type.</DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            onOpenChange(false)
            void createGraph(name)
          }}
        >
          <Input ref={inputRef} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
          <Button type="submit">Create</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Delete right away, with Undo in the toast. */
export async function deleteWithUndo(id: string) {
  const rec = await getRecord<SDoc>(id)
  if (!rec) return
  await deleteGraph(id)
  toast(`Deleted “${rec.name}”`, {
    duration: 8000,
    action: { label: 'Undo', onClick: () => void restoreGraph(rec as GraphRecord) },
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
