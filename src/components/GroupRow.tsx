import { useEffect, useRef, useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AlignLeft, ArrowDown, ArrowUp, ChevronRight, Eye, EyeOff, Folder, FolderOpen, GripVertical, Pencil, Plus, Trash2, Ungroup } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import type { DocResult } from '@/lang/evaluate'
import { canMove, membersOf, visibleRows } from '@/state/groups'
import { useStore, type Line } from '@/state/store'
import { cn } from '@/lib/utils'
import { AutoTextarea } from './AutoTextarea'

/** A group header in the sidebar: name, collapse, visibility of everything in it. */
export function GroupRow({ line, result }: { line: Line; result: DocResult }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: line.id })
  const inputRef = useRef<HTMLInputElement>(null)
  const lines = useStore((s) => s.lines)
  const focusId = useStore((s) => s.focusId)
  const focusCaret = useStore((s) => s.focusCaret)
  const s = useStore.getState()
  // The description field shows when there is one, or while it's being written.
  const [describing, setDescribing] = useState(false)
  const descRef = useRef<HTMLTextAreaElement>(null)
  const hasDescription = !!line.description?.trim()

  useEffect(() => {
    if (!describing) return
    // After the context menu has closed and handed focus back.
    const t = setTimeout(() => {
      const el = descRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 60)
    return () => clearTimeout(t)
  }, [describing])

  const finishDescription = () => {
    setDescribing(false)
    const text = useStore.getState().lines.find((l) => l.id === line.id)?.description
    if (text !== undefined && !text.trim()) s.patch(line.id, { description: undefined })
  }

  useEffect(() => {
    if (focusId !== line.id || !inputRef.current) return
    const el = inputRef.current
    el.focus()
    if (focusCaret === 'start') el.setSelectionRange(0, 0)
    else el.select() // a fresh group: typing replaces "Group 1"
    s.focus(null)
  }, [focusId, focusCaret, line.id, s])

  const members = membersOf(lines, line.id)
  const defs = members.filter((m) => m.text.trim() !== '')
  const errors = members.filter((m) => result.lines.get(m.id)?.error).length
  const toggleCollapsed = () => s.patch(line.id, { collapsed: !line.collapsed })
  const toggleVisible = () => s.patch(line.id, { visible: !line.visible })

  const deleteWithLines = () => {
    const before = useStore.getState().lines
    s.deleteGroup(line.id, true)
    toast(`Deleted “${line.text || 'group'}” and ${defs.length} line${defs.length === 1 ? '' : 's'}`, {
      action: { label: 'Undo', onClick: () => useStore.setState({ lines: before }) },
    })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const rows = visibleRows(useStore.getState().lines)
    const i = rows.findIndex((l) => l.id === line.id)
    if (e.key === 'Enter') {
      // Enter on the name adds the first line inside the group.
      e.preventDefault()
      s.insertAfter(line.id)
    } else if (e.key === 'ArrowUp' && i > 0) {
      e.preventDefault()
      s.focus(rows[i - 1].id)
    } else if (e.key === 'ArrowDown' && i < rows.length - 1) {
      e.preventDefault()
      s.focus(rows[i + 1].id)
    }
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} />}
        className={cn(
          'group relative flex border-b border-border bg-muted/25 select-text data-popup-open:bg-muted/50',
          isDragging && 'z-10 opacity-80 shadow-lg',
        )}
      >
        <div
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className="flex w-7 shrink-0 cursor-grab touch-none flex-col items-center bg-muted/40 pt-2.5 text-muted-foreground select-none active:cursor-grabbing"
          title="Drag to move the whole group"
        >
          {line.collapsed ? <Folder className="size-3.5 group-hover:hidden" /> : <FolderOpen className="size-3.5 group-hover:hidden" />}
          <GripVertical className="hidden size-3.5 group-hover:block" />
        </div>

        <div className="flex w-8 shrink-0 justify-center pt-1.5">
          <button
            type="button"
            aria-label={line.collapsed ? 'Expand group' : 'Collapse group'}
            aria-expanded={!line.collapsed}
            onClick={toggleCollapsed}
            className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className={cn('size-4 transition-transform duration-150', !line.collapsed && 'rotate-90')} />
          </button>
        </div>

        <div className="min-w-0 flex-1 py-1.5 pr-16">
          <input
            ref={inputRef}
            value={line.text}
            spellCheck={false}
            autoComplete="off"
            placeholder="Group name"
            aria-label="Group name"
            onChange={(e) => s.setText(line.id, e.target.value)}
            onKeyDown={onKeyDown}
            className={cn('w-full bg-transparent text-sm font-semibold outline-none', !line.visible && 'text-muted-foreground')}
          />
          {hasDescription || describing ? (
            <AutoTextarea
              ref={descRef}
              value={line.description ?? ''}
              spellCheck={false}
              placeholder="What this group shows"
              aria-label="Group description"
              onChange={(e) => s.patch(line.id, { description: e.target.value })}
              onFocus={() => setDescribing(true)}
              onBlur={finishDescription}
              onKeyDown={(e) => {
                // Enter or Esc finishes; Shift+Enter starts a new paragraph.
                if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
                  e.preventDefault()
                  e.currentTarget.blur()
                }
              }}
              className="mt-0.5 w-full bg-transparent text-xs leading-snug text-muted-foreground outline-none placeholder:text-muted-foreground/50"
            />
          ) : null}
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>
              {defs.length} line{defs.length === 1 ? '' : 's'}
              {!line.visible ? ' · hidden' : ''}
            </span>
            {errors ? (
              <span className="text-destructive">
                {errors} error{errors === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
        </div>

        <div className="absolute top-1.5 right-1 flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            title="Add a line to this group"
            className={ROW_ACTION_HIDDEN}
            onClick={() => s.insertAfter(members.at(-1)?.id ?? line.id)}
          >
            <Plus />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            title={line.visible ? 'Hide everything in the group' : 'Show the group'}
            aria-pressed={!line.visible}
            className={line.visible ? ROW_ACTION_HIDDEN : undefined}
            onClick={toggleVisible}
          >
            {line.visible ? <Eye /> : <EyeOff />}
          </Button>
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent className="w-56">
        <ContextMenuItem onClick={() => s.insertAfter(members.at(-1)?.id ?? line.id)}>
          <Plus /> Add line to group
        </ContextMenuItem>
        <ContextMenuItem onClick={() => s.focus(line.id)}>
          <Pencil /> Rename
        </ContextMenuItem>
        <ContextMenuItem onClick={() => setDescribing(true)}>
          <AlignLeft /> {hasDescription ? 'Edit description' : 'Add description'}
        </ContextMenuItem>
        <ContextMenuItem onClick={toggleCollapsed}>
          <ChevronRight /> {line.collapsed ? 'Expand' : 'Collapse'}
        </ContextMenuItem>
        <ContextMenuItem onClick={toggleVisible}>
          {line.visible ? <EyeOff /> : <Eye />} {line.visible ? 'Hide all' : 'Show all'}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={!canMove(lines, line.id, -1)} onClick={() => s.moveBy(line.id, -1)}>
          <ArrowUp /> Move group up
        </ContextMenuItem>
        <ContextMenuItem disabled={!canMove(lines, line.id, 1)} onClick={() => s.moveBy(line.id, 1)}>
          <ArrowDown /> Move group down
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => s.deleteGroup(line.id, false)}>
          <Ungroup /> Ungroup (keep lines)
        </ContextMenuItem>
        <ContextMenuItem variant="destructive" onClick={deleteWithLines}>
          <Trash2 /> Delete group and lines
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

const ROW_ACTION_HIDDEN =
  'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100'
