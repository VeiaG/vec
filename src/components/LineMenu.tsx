import { ArrowDown, ArrowUp, Axis3d, Copy, Eye, EyeOff, Palette, Pencil, Plus, Trash2 } from 'lucide-react'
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
import { spaceDim } from '@/lang/values'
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
          <ContextMenuItem disabled={index === 0} onClick={() => s.move(index, index - 1)}>
            <ArrowUp /> Move up
          </ContextMenuItem>
          <ContextMenuItem disabled={index === lines.length - 1} onClick={() => s.move(index, index + 1)}>
            <ArrowDown /> Move down
          </ContextMenuItem>
        </>
      )}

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
