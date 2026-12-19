// The MCP server: tools that let an AI agent read and edit the signed-in user's cloud graphs.
// Stateless (a fresh server per request); the user comes from the OAuth access token.

import type { DatabaseSync } from 'node:sqlite'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { GraphRow, GraphStore } from '../graphs.ts'
import { HttpError, isAdmin, type Member, type WriteLimiter } from '../limits.ts'
import { getSettings } from '../settings.ts'
import { fromStored, groupColor, listing, nextColor, report, toStored, type Doc, type Line, type SDoc } from './doc.ts'
import { fullReference } from './reference.ts'

const INSTRUCTIONS = `Vec is a playground for vectors and linear algebra (vec.veiag.dev). A graph is a list of lines in a small math language; every drawable value (vectors, points, planes, segments, matrices' bases, labels) appears in a 2D/3D picture that the user sees live in their browser.

These tools work on the user's cloud graphs. Before writing lines, call get_language_reference once: the language is not JavaScript or Python. Lines are numbered from 1. Editing tools return the graph with each line's computed value or error (for big graphs only the changed lines and any errors), so check it and fix errors. Batch your edits: add_lines and update_lines take many lines per call, lines can carry a color, and groups ({group, color, description, lines}) organize a scene — lines in a group share its color unless they set one. Say what a group shows in its description, not in a \`// comment\` line above it: a comment is a line of its own and stays behind when lines move into groups. replace_lines rewrites everything (groups included) in one call. 3D is drawn Z-up by default; if the user follows a book or engine where Y points up, set update_graph_settings coordinates to "y-up" (right-handed, OpenGL) or "y-up-left" (left-handed: Unity, DirectX, +Z into the screen). Use sliders (\`t = 30\`) to make things adjustable. Give the user the graph's link when you create one.`

const id = z.string().describe('Graph id (starts with "c"), from list_graphs')
const lineNo = z.number().int().min(1).describe('Line number, as shown by get_graph (1 = first line)')
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .describe('#rrggbb')

/** A line: its text, or the text with options. */
const lineSpec = z.union([z.string(), z.strictObject({ text: z.string(), color: color.optional(), hidden: z.boolean().optional() })])
type LineSpec = z.infer<typeof lineSpec>
/** A line, or a whole group of lines. */
const item = z.union([
  lineSpec,
  z.strictObject({
    group: z.string().min(1).describe('Group name'),
    color: color.optional().describe('Color for the group’s lines that don’t set one'),
    description: z.string().optional().describe('What the group shows, a sentence or two; shown under its name'),
    collapsed: z.boolean().optional(),
    hidden: z.boolean().optional(),
    lines: z.array(lineSpec),
  }),
])
type Item = z.infer<typeof item>
const items = z.array(item).max(1000).describe('Lines in order; an item is a line (string or {text, color?, hidden?}) or a group {group, color?, description?, lines}')
const coords = z.enum(['z-up', 'y-up', 'y-up-left']).describe('Coordinate system for 3D')

interface Deps {
  db: DatabaseSync
  cfg: Config
  graphs: GraphStore
  limitWrites: WriteLimiter
}

export function createVecMcp({ db, cfg, graphs, limitWrites }: Deps, user: Member) {
  const server = new McpServer({ name: 'vec', title: 'Vec', version: '1.0.0', websiteUrl: cfg.baseUrl }, { instructions: INSTRUCTIONS })
  const link = (gid: string) => `${cfg.baseUrl}/g/${gid}`

  const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] })
  const fail = (t: string) => ({ content: [{ type: 'text' as const, text: t }], isError: true })

  /** Run a tool body; turn our errors into readable tool errors. */
  const run = async (fn: () => string | Promise<string>) => {
    try {
      return text(await fn())
    } catch (e) {
      if (e instanceof HttpError) return fail(e.message)
      throw e
    }
  }

  const show = (row: Pick<GraphRow, 'id' | 'name'>, doc: Doc, note?: string, only?: Set<Line>) =>
    [note, listing(row.name, row.id, doc, only), '', `Open: ${link(row.id)}`].filter((x) => x !== undefined).join('\n')

  const load = (gid: string) => {
    const row = graphs.get(user.id, gid)
    return { row, doc: fromStored(JSON.parse(row.data) as SDoc) }
  }

  // ── reading ──

  server.registerTool(
    'get_language_reference',
    {
      title: 'Language reference',
      description: 'The Vec language: syntax, types, and every built-in function with examples. Read it before writing lines.',
      annotations: { readOnlyHint: true },
    },
    () => text(fullReference()),
  )

  server.registerTool(
    'list_graphs',
    {
      title: 'List graphs',
      description: "The user's cloud graphs, most recently changed first.",
      annotations: { readOnlyHint: true },
    },
    () =>
      run(() => {
        const rows = graphs.list(user.id)
        const s = getSettings(db)
        const limit = isAdmin(user) ? 'no limit' : `limit ${user.graphLimit ?? s.defaultGraphLimit}`
        if (!rows.length) return `No cloud graphs yet (${limit}). Create one with create_graph.`
        return [
          `${rows.length} cloud graphs (${limit}):`,
          ...rows.map((r) => `- ${r.id}  “${r.name}” — ${r.lines} lines, changed ${new Date(r.updated_at).toISOString()}`),
          '',
          'Graphs the user keeps only in their browser are not visible here; they can move one to the cloud from its menu.',
        ].join('\n')
      }),
  )

  server.registerTool(
    'get_graph',
    {
      title: 'Read a graph',
      description: 'All lines of a graph, numbered, with each line’s value or error, color and group.',
      inputSchema: z.strictObject({ graph_id: id }),
      annotations: { readOnlyHint: true },
    },
    ({ graph_id }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        return show(row, doc)
      }),
  )

  server.registerTool(
    'evaluate',
    {
      title: 'Try lines',
      description: 'Evaluate lines without saving anything, to test expressions. Returns each line’s value or error.',
      inputSchema: z.strictObject({
        lines: z.array(z.string()).min(1).max(200),
        angle: z.enum(['deg', 'rad']).optional().describe('Angle unit for trigonometry (default deg)'),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ lines, angle }) => {
      const doc: Doc = { lines: lines.map((t) => ({ t, group: null })), angle: angle ?? 'deg', view: 'auto', projection: 'persp', coords: 'z-up' }
      return text(
        report(doc)
          .map((r) => `${r.line}. ${r.text}\n   ${r.error ? `✗ ${r.error}` : r.value !== undefined ? `= ${r.value} · ${r.type}` : (r.type ?? r.kind)}`)
          .join('\n'),
      )
    },
  )

  // ── writing ──

  /** Short answers for big graphs: just what changed (plus errors) above this many lines. */
  const FULL_UP_TO = 30

  /** Save an edited document (limits apply) and describe the result. */
  const save = (row: GraphRow, doc: Doc, note: string, changed?: Set<Line>, patch: { name?: string } = {}) => {
    limitWrites(user, getSettings(db).writesPerMinute)
    const data = toStored(doc)
    const saved = graphs.update(user, row.id, { data, ...patch }, 'agent')
    return show(saved, doc, note, changed && doc.lines.length > FULL_UP_TO ? changed : undefined)
  }

  const checkLine = (doc: Doc, n: number) => {
    if (n > doc.lines.length) throw new HttpError(400, 'bad_line', `Line ${n} doesn't exist; the graph has ${doc.lines.length} lines.`)
    return doc.lines[n - 1]
  }

  /** The group named `name`, created at `at` (default: the end) if there's none. */
  const groupNamed = (doc: Doc, name: string, at = doc.lines.length): Line => {
    const found = doc.lines.find((l) => l.k === 'g' && l.t === name)
    if (found) return found
    const header: Line = { t: name, k: 'g', group: null }
    doc.lines.splice(at, 0, header)
    return header
  }

  const setDescription = (header: Line, text: string) => {
    if (text.trim()) header.d = text
    else delete header.d
  }

  /** A new line: explicit color, else its group's color, else the least used palette color. */
  const makeLine = (doc: Doc, spec: LineSpec, group: Line | null, extra: Line[] = [], groupFallback?: string): Line => {
    const s = typeof spec === 'string' ? { text: spec } : spec
    const c = s.color ?? groupFallback ?? (group ? groupColor({ ...doc, lines: [...doc.lines, ...extra] }, group) : undefined)
    const line: Line = { t: s.text, c: c ?? nextColor([...doc.lines, ...extra]), group }
    if (s.hidden) line.h = 1
    return line
  }

  /** Build lines from a list where an item may be a whole group: `{group, color?, collapsed?, lines}`. */
  const build = (doc: Doc, items: Item[], keep?: Map<string, Line>): Line[] => {
    const out: Line[] = []
    const one = (spec: LineSpec, group: Line | null, groupFallback?: string) => {
      const s = typeof spec === 'string' ? { text: spec } : spec
      const prev = keep?.get(s.text.trim())
      if (prev && keep) {
        keep.delete(s.text.trim())
        const l: Line = { ...prev, t: s.text, group }
        if (s.color) l.c = s.color
        if (s.hidden !== undefined) {
          if (s.hidden) l.h = 1
          else delete l.h
        }
        out.push(l)
      } else out.push(makeLine(doc, s, group, out, groupFallback))
    }
    for (const item of items) {
      if (typeof item === 'object' && 'group' in item) {
        const header: Line = { t: item.group, k: 'g', group: null }
        if (item.collapsed) header.x = 1
        if (item.description?.trim()) header.d = item.description
        if (item.hidden) header.h = 1
        out.push(header)
        // Without a color of their own, a group's lines share one: the group's, or the first line's.
        let fallback = item.color
        for (const spec of item.lines) {
          one(spec, header, fallback)
          fallback ??= out.at(-1)!.c
        }
      } else one(item, null)
    }
    return out
  }

  server.registerTool(
    'create_graph',
    {
      title: 'Create a graph',
      description:
        'Create a new cloud graph. `lines` may mix plain lines, line objects and groups (see add_lines / replace_lines). Regular users can keep a limited number of cloud graphs.',
      inputSchema: z.strictObject({
        name: z.string().min(1).max(120),
        lines: items.optional(),
        angle: z.enum(['deg', 'rad']).optional(),
        coordinates: coords.optional(),
      }),
    },
    ({ name, lines, angle, coordinates }) =>
      run(() => {
        limitWrites(user, getSettings(db).writesPerMinute)
        const doc: Doc = { lines: [], angle: angle ?? 'deg', view: 'auto', projection: 'persp', coords: coordinates ?? 'z-up' }
        doc.lines = build(doc, lines?.length ? lines : [''])
        const row = graphs.create(user, { name, data: toStored(doc) })
        return show(row, doc, 'Created.')
      }),
  )

  server.registerTool(
    'add_lines',
    {
      title: 'Add lines',
      description:
        'Insert lines. Each line is a string or {text, color?, hidden?}. By default they go at the end; with `group`, at the end of that group (created at the insert position if missing). Lines added to a group without a color take the group’s color (its first line’s). `group_description` sets the group’s description.',
      inputSchema: z.strictObject({
        graph_id: id,
        lines: z.array(lineSpec).min(1).max(500),
        after_line: z.number().int().min(0).optional().describe('Insert after this line number; 0 = at the top. Default: at the end.'),
        group: z.string().optional().describe('Name of a group to put the lines in'),
        group_color: color.optional().describe('Color for a group created here (its lines take it unless they set their own)'),
        group_description: z.string().optional().describe('Description of that group, shown under its name (replaces an existing one)'),
      }),
    },
    ({ graph_id, lines, after_line, group, group_color, group_description }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        let at = after_line === undefined ? doc.lines.length : Math.min(after_line, doc.lines.length)
        let header: Line | null = null
        let fallback: string | undefined
        if (group) {
          const existed = doc.lines.some((l) => l.k === 'g' && l.t === group)
          header = groupNamed(doc, group, at)
          if (group_description !== undefined) setDescription(header, group_description)
          if (existed) {
            const members = doc.lines.filter((l) => l.group === header)
            at = doc.lines.indexOf(members.at(-1) ?? header) + 1
          } else {
            at = doc.lines.indexOf(header) + 1
            fallback = group_color
          }
        } else if (at > 0 && at < doc.lines.length) {
          // Inserting inside a group (between its lines) puts the new lines in that group.
          const before = doc.lines[at - 1]
          const g = before.k === 'g' ? before : before.group
          if (g && doc.lines[at]?.group === g) header = g
        }
        const added: Line[] = []
        for (const spec of lines) {
          added.push(makeLine(doc, spec, header, added, fallback))
          fallback ??= header && !groupColor(doc, header) ? added.at(-1)!.c : undefined
        }
        doc.lines.splice(at, 0, ...added)
        const changed = new Set(added)
        if (header && group_description !== undefined) changed.add(header) // show the new description
        return save(row, doc, `Added ${added.length} line${added.length === 1 ? '' : 's'}.`, changed)
      }),
  )

  server.registerTool(
    'update_lines',
    {
      title: 'Change lines',
      description:
        'Change several lines at once: text, color, visibility, the basis of a matrix, or the group (a group name, created at the end if missing; null takes the line out of its group). For a group header, `text` renames the group, `description` sets what it shows ("" removes it) and `hidden` hides all its lines. Line numbers refer to the graph before this call.',
      inputSchema: z.strictObject({
        graph_id: id,
        changes: z
          .array(
            z.strictObject({
              line: lineNo,
              text: z.string().optional(),
              color: color.optional(),
              hidden: z.boolean().optional(),
              show_basis: z.boolean().optional().describe('For a matrix line: draw its basis vectors'),
              description: z.string().optional().describe('For a group header: its description, shown under the name ("" removes it)'),
              group: z.string().nullable().optional().describe('Move the line into this group (null: out of any group)'),
            }),
          )
          .min(1)
          .max(500),
      }),
    },
    ({ graph_id, changes }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        const targets = changes.map((c) => checkLine(doc, c.line))
        const changed = new Set<Line>()
        changes.forEach((c, i) => {
          const l = targets[i]
          changed.add(l)
          if (c.text !== undefined) l.t = c.text
          if (c.color !== undefined && l.k !== 'g') l.c = c.color
          if (c.hidden !== undefined) {
            if (c.hidden) l.h = 1
            else delete l.h
          }
          if (c.show_basis !== undefined && l.k !== 'g') {
            if (c.show_basis) l.b = 1
            else delete l.b
          }
          if (c.description !== undefined) {
            if (l.k !== 'g') throw new HttpError(400, 'bad_line', `Line ${c.line} isn't a group header; only groups have a description.`)
            setDescription(l, c.description)
          }
          if (c.group !== undefined && l.k !== 'g') {
            const g = c.group === null ? null : groupNamed(doc, c.group)
            if (g !== l.group) {
              // Move it to the end of its new group (or right after the old one when leaving it).
              const old = l.group
              doc.lines.splice(doc.lines.indexOf(l), 1)
              l.group = g
              const anchor = g ? (doc.lines.filter((m) => m.group === g).at(-1) ?? g) : (old && doc.lines.filter((m) => m.group === old).at(-1)) || old
              doc.lines.splice(anchor ? doc.lines.indexOf(anchor) + 1 : doc.lines.length, 0, l)
            }
          }
        })
        return save(row, doc, `Changed ${changed.size} line${changed.size === 1 ? '' : 's'}.`, changed)
      }),
  )

  server.registerTool(
    'delete_lines',
    {
      title: 'Delete lines',
      description: 'Delete lines by number. Deleting a group header keeps its lines (they leave the group).',
      inputSchema: z.strictObject({ graph_id: id, lines: z.array(lineNo).min(1) }),
      annotations: { destructiveHint: true },
    },
    ({ graph_id, lines }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        for (const n of lines) checkLine(doc, n)
        const gone = new Set(lines.map((n) => doc.lines[n - 1]))
        doc.lines = doc.lines.filter((l) => !gone.has(l))
        const freed = new Set<Line>()
        for (const l of doc.lines) {
          if (l.group && gone.has(l.group)) {
            l.group = null
            freed.add(l)
          }
        }
        if (!doc.lines.length) doc.lines.push(makeLine(doc, '', null))
        return save(row, doc, `Deleted ${gone.size} line${gone.size === 1 ? '' : 's'}.`, freed)
      }),
  )

  server.registerTool(
    'replace_lines',
    {
      title: 'Rewrite a graph',
      description:
        'Replace all lines at once, groups included: an item is a line (string or {text, color?, hidden?}) or a group {group, color?, description?, collapsed?, hidden?, lines}. A group’s lines without a color share the group’s color (or its first line’s). Lines whose text is unchanged keep their color and slider settings. Use it to restructure a whole scene in one call.',
      inputSchema: z.strictObject({ graph_id: id, lines: items }),
      annotations: { destructiveHint: true },
    },
    ({ graph_id, lines }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        const keep = new Map(doc.lines.filter((l) => l.k !== 'g').map((l) => [l.t.trim(), l]))
        const next: Doc = { ...doc, lines: [] }
        next.lines = build(next, lines.length ? lines : [''], keep)
        return save(row, next, `Replaced all lines (${next.lines.length}).`)
      }),
  )

  server.registerTool(
    'update_graph_settings',
    {
      title: 'Graph settings',
      description:
        'Rename a graph or change its angle unit, view (auto / 2d / 3d), 3D projection, or coordinate system: z-up (math, Blender; the default), y-up (OpenGL, three.js) or y-up-left (left-handed: Unity, DirectX, many graphics books, where +Z points into the screen). The coordinate system only changes how 3D is drawn, never the values.',
      inputSchema: z.strictObject({
        graph_id: id,
        name: z.string().min(1).max(120).optional(),
        angle: z.enum(['deg', 'rad']).optional(),
        view: z.enum(['auto', '2d', '3d']).optional(),
        projection: z.enum(['persp', 'ortho']).optional(),
        coordinates: coords.optional(),
      }),
    },
    ({ graph_id, name, angle, view, projection, coordinates }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        if (angle) doc.angle = angle
        if (view) doc.view = view
        if (projection) doc.projection = projection
        if (coordinates) doc.coords = coordinates
        return save(row, doc, 'Settings updated.', new Set(), name ? { name } : {})
      }),
  )

  return server
}

/** Answer one MCP request (stateless JSON responses, no sessions). */
export async function handleMcp(deps: Deps, user: Member, request: Request): Promise<Response> {
  const server = createVecMcp(deps, user)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  const res = await transport.handleRequest(request)
  void server.close()
  return res
}
