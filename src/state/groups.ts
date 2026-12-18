// Sidebar groups (folders). The document stays a flat list of lines; a group is
// a header line (`kind: 'group'`, its text is the group's name) and its members
// are the lines whose `group` is the header's id. Members always sit right
// after their header (normalize keeps it so). Groups are only for organizing:
// names stay global and evaluation ignores them.

import type { Line } from './store'

export const isGroup = (l: Line | undefined): boolean => l?.kind === 'group'

/** Put every member right after its header (members keep their relative order); drop dangling group ids. */
export function normalize(lines: Line[]): Line[] {
  const headers = new Set(lines.filter(isGroup).map((l) => l.id))
  const members = new Map<string, Line[]>()
  const fixed = lines.map((l) => {
    if (isGroup(l) && l.group) return { ...l, group: undefined } // no nesting
    if (l.group && !headers.has(l.group)) return { ...l, group: undefined }
    return l
  })
  for (const l of fixed) if (l.group) members.set(l.group, [...(members.get(l.group) ?? []), l])
  const out: Line[] = []
  for (const l of fixed) {
    if (l.group) continue
    out.push(l)
    if (isGroup(l)) out.push(...(members.get(l.id) ?? []))
  }
  return out
}

export const membersOf = (lines: Line[], groupId: string) => lines.filter((l) => l.group === groupId)

/** Lines shown in the sidebar: everything except members of collapsed groups. */
export function visibleRows(lines: Line[]): Line[] {
  const collapsed = new Set(lines.filter((l) => isGroup(l) && l.collapsed).map((l) => l.id))
  return lines.filter((l) => !l.group || !collapsed.has(l.group))
}

/** Whether a line is drawn: its own checkbox and, inside a group, the group's. */
export function drawnIds(lines: Line[]): Set<string> {
  const hidden = new Set(lines.filter((l) => isGroup(l) && !l.visible).map((l) => l.id))
  return new Set(lines.filter((l) => !isGroup(l) && l.visible && !(l.group && hidden.has(l.group))).map((l) => l.id))
}

/**
 * Drag-and-drop: move `activeId` to where `overId` is in the visible rows.
 * A header carries its whole group. A line joins the group it lands in:
 * directly under an open header, or above a member. Dropped just below a
 * group's last member it stays in that group only if it came from it.
 */
export function reorder(lines: Line[], activeId: string, overId: string): Line[] {
  if (activeId === overId) return lines
  const byId = new Map(lines.map((l) => [l.id, l]))
  const active = byId.get(activeId)
  if (!active) return lines
  // The visible order without the dragged header's own members (they travel with it).
  const rows = visibleRows(lines)
    .filter((l) => !(isGroup(active) && l.group === active.id))
    .map((l) => l.id)
  const from = rows.indexOf(activeId)
  const to = rows.indexOf(overId)
  if (from < 0 || to < 0) return lines
  rows.splice(from, 1)
  rows.splice(to, 0, activeId)

  let moved = active
  if (!isGroup(active)) {
    const above = byId.get(rows[to - 1])
    const below = byId.get(rows[to + 1])
    let group: string | undefined
    if (below?.group) group = below.group
    else if (isGroup(above) && !above!.collapsed) group = above!.id
    else if (above?.group) group = above.group === active.group ? above.group : undefined
    moved = { ...active, group }
  }
  // Rebuild the full list: visible order plus hidden members (normalize puts them back under their header).
  const shown = new Set(rows)
  const order = [...rows.map((id) => (id === activeId ? moved : byId.get(id)!)), ...lines.filter((l) => !shown.has(l.id))]
  return normalize(order)
}

/**
 * Menu "Move up / down": a line swaps with its neighbour inside its own group
 * (or among top-level rows); a header swaps its whole block with the next block.
 */
export function moveBy(lines: Line[], id: string, dir: -1 | 1): Line[] {
  const line = lines.find((l) => l.id === id)
  if (!line) return lines
  // Units to reorder: siblings of `line` — members of the same group, or top-level blocks.
  const siblings = line.group ? membersOf(lines, line.group) : lines.filter((l) => !l.group)
  const i = siblings.findIndex((l) => l.id === id)
  const j = i + dir
  if (j < 0 || j >= siblings.length) return lines
  const swapped = [...siblings]
  ;[swapped[i], swapped[j]] = [swapped[j], swapped[i]]
  if (line.group) {
    // Rewrite the group's slice in the new order.
    let k = 0
    return lines.map((l) => (l.group === line.group ? swapped[k++] : l))
  }
  // Top level: lay the blocks out again; normalize re-attaches members.
  return normalize([...swapped, ...lines.filter((l) => l.group)])
}

/** Can this line move up/down (for disabling menu items)? */
export function canMove(lines: Line[], id: string, dir: -1 | 1): boolean {
  return moveBy(lines, id, dir) !== lines
}
