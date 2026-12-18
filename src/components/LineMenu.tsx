import { ArrowDown, ArrowUp, Axis3d, Copy, Eye, EyeOff, Folder, FolderInput, FolderOutput, FolderPlus, Grid3x3, Palette, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  ContextMenuCheckboxItem,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu'
import type { LineResult } from '@/lang/evaluate'
import { matrixCells, matrixLiteral } from '@/lang/matrixText'
import { spaceDim } from '@/lang/values'
import { canMove, isGroup } from '@/state/groups'
import { useStore } from '@/state/store'
import { ColorPicker } from './ColorPicker'

interface Props {
  id: string
  result?: LineResult
  /** Opened from the viewport: show a title and "Edit", hide reordering. */
  fromViewport?: boolean
}

/** Context-menu items for one definition line; shared by the sidebar row and the viewport. */
export function LineMenuItems({ id, result, fromViewport }: Props) {
  const lines = useStore((s) => s.lines)
  const index = lines.findIndex((l) => l.id === id)
  const line = lines[index]
  if (!line) return null
  const s = useStore.getState()
  const value = result?.value
  const drawable = !!value && spaceDim(value) > 0
  const isMatrix = value?.kind === 'matrix' && drawable
  const groups = lines.filter(isGroup)

  return (
    <>
      {fromViewport ? (
        <ContextMenuGroup>
          <ContextMenuLabel className="max-w-64 truncate font-mono">{line.text}</ContextMenuLabel>
        </ContextMenuGroup>
      ) : null}
      {fromViewport ? (
        <ContextMenuItem onClick={() => s.focus(id)}>
          <Pencil /> Edit definition
        </ContextMenuItem>
      ) : (
        <>
          <ContextMenuItem onClick={() => s.insertAfter(id)}>
            <Plus /> Insert line below <ContextMenuShortcut>Enter</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => s.duplicate(id)}>
            <Copy /> Duplicate
          </ContextMenuItem>
          <ContextMenuItem disabled={!canMove(lines, id, -1)} onClick={() => s.moveBy(id, -1)}>
            <ArrowUp /> Move up
          </ContextMenuItem>
          <ContextMenuItem disabled={!canMove(lines, id, 1)} onClick={() => s.moveBy(id, 1)}>
            <ArrowDown /> Move down
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <FolderInput /> Move to group
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="w-48">
              {groups.map((g) => (
                <ContextMenuItem key={g.id} disabled={line.group === g.id} onClick={() => s.setGroup(id, g.id)}>
                  <Folder /> <span className="truncate">{g.text || 'Untitled group'}</span>
                </ContextMenuItem>
              ))}
              {groups.length ? <ContextMenuSeparator /> : null}
              <ContextMenuItem
                onClick={() => {
                  // New group right where the line is, with the line inside it.
                  const first = index === 0
                  const g = s.addGroup(first ? null : (line.group ?? lines[index - 1].id))
                  s.setGroup(id, g)
                  if (first) s.reorder(g, useStore.getState().lines[0].id)
                }}
              >
                <FolderPlus /> New group
              </ContextMenuItem>
              {line.group ? (
                <ContextMenuItem onClick={() => s.setGroup(id, undefined)}>
                  <FolderOutput /> Remove from group
                </ContextMenuItem>
              ) : null}
            </ContextMenuSubContent>
          </ContextMenuSub>
        </>
      )}
      {value?.kind === 'matrix' && !matrixCells(line.text) ? (
        // e.g. `R = rotZ(a)` → `R = [[0.866, -0.5, 0], …]` — the formula is replaced by its current numbers.
        <ContextMenuItem
          title="Replaces the formula with its current values"
          onClick={() => s.setText(id, `${result?.name ? `${result.name} = ` : ''}${matrixLiteral(value.m)}`)}
        >
          <Grid3x3 /> Convert to table of values
        </ContextMenuItem>
      ) : null}

      {drawable ? (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => s.patch(id, { visible: !line.visible })}>
            {line.visible ? <EyeOff /> : <Eye />} {line.visible ? 'Hide' : 'Show'}
          </ContextMenuItem>
          {isMatrix ? (
            <ContextMenuCheckboxItem
              checked={!!line.showBasis}
              onCheckedChange={(c) => s.patch(id, { showBasis: c, visible: true })}
            >
              <Axis3d /> Show basis i, j, k
            </ContextMenuCheckboxItem>
          ) : null}
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Palette /> Color
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="w-auto p-3">
              <ColorPicker value={line.color} onChange={(c) => s.patch(id, { color: c })} />
            </ContextMenuSubContent>
          </ContextMenuSub>
        </>
      ) : null}

      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => s.remove(id)}>
        <Trash2 /> Delete
      </ContextMenuItem>
    </>
  )
}
