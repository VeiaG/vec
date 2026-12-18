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
import { fromStored, listing, nextColor, report, toStored, type Doc, type Line, type SDoc } from './doc.ts'
import { fullReference } from './reference.ts'

const INSTRUCTIONS = `Vec is a playground for vectors and linear algebra (vec.veiag.dev). A graph is a list of lines in a small math language; every drawable value (vectors, points, planes, segments, matrices' bases, labels) appears in a 2D/3D picture that the user sees live in their browser.

These tools work on the user's cloud graphs. Before writing lines, call get_language_reference once: the language is not JavaScript or Python. Lines are numbered from 1; every editing tool returns the whole graph again with each line's computed value or error, so check it and fix errors. Prefer small edits (add_lines, update_line) over replace_lines, so the user's colors and groups stay. Use sliders (\`t = 30\`) to make things adjustable. Give the user the graph's link when you create one.`

const id = z.string().describe('Graph id (starts with "c"), from list_graphs')
const lineNo = z.number().int().min(1).describe('Line number, as shown by get_graph (1 = first line)')
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .describe('#rrggbb')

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

  const show = (row: Pick<GraphRow, 'id' | 'name'>, doc: Doc, note?: string) =>
    [note, listing(row.name, row.id, doc), '', `Open: ${link(row.id)}`].filter((x) => x !== undefined).join('\n')

  const load = (gid: string) => {
    const row = graphs.get(user.id, gid)
    return { row, doc: fromStored(JSON.parse(row.data) as SDoc) }
  }

  /** Save an edited document (limits apply) and describe the result. */
  const save = (row: GraphRow, doc: Doc, note: string, patch: { name?: string } = {}) => {
    limitWrites(user, getSettings(db).writesPerMinute)
    const data = toStored(doc)
    const saved = graphs.update(user, row.id, { data, ...patch }, 'agent')
    return show(saved, doc, note)
  }

  const checkLine = (doc: Doc, n: number) => {
    if (n > doc.lines.length) throw new HttpError(400, 'bad_line', `Line ${n} doesn't exist; the graph has ${doc.lines.length} lines.`)
    return doc.lines[n - 1]
  }

  const newLine = (doc: Doc, t: string, group: Line | null = null): Line => ({ t, c: nextColor(doc.lines), group })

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
      inputSchema: { graph_id: id },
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
      inputSchema: {
        lines: z.array(z.string()).min(1).max(200),
        angle: z.enum(['deg', 'rad']).optional().describe('Angle unit for trigonometry (default deg)'),
      },
      annotations: { readOnlyHint: true },
    },
    ({ lines, angle }) => {
      const doc: Doc = { lines: lines.map((t) => ({ t, group: null })), angle: angle ?? 'deg', view: 'auto', projection: 'persp' }
      return text(
        report(doc)
          .map((r) => `${r.line}. ${r.text}\n   ${r.error ? `✗ ${r.error}` : r.value !== undefined ? `= ${r.value} · ${r.type}` : (r.type ?? r.kind)}`)
          .join('\n'),
      )
    },
  )

  // ── writing ──

  server.registerTool(
    'create_graph',
    {
      title: 'Create a graph',
      description: 'Create a new cloud graph, optionally with lines. Regular users can keep a limited number of cloud graphs.',
      inputSchema: {
        name: z.string().min(1).max(120),
        lines: z.array(z.string()).max(1000).optional().describe('Lines of the graph, in order'),
        angle: z.enum(['deg', 'rad']).optional(),
      },
    },
    ({ name, lines, angle }) =>
      run(() => {
        limitWrites(user, getSettings(db).writesPerMinute)
        const doc: Doc = { lines: [], angle: angle ?? 'deg', view: 'auto', projection: 'persp' }
        for (const t of lines?.length ? lines : ['']) doc.lines.push(newLine(doc, t))
        const row = graphs.create(user, { name, data: toStored(doc) })
        return show(row, doc, 'Created.')
      }),
  )

  server.registerTool(
    'add_lines',
    {
      title: 'Add lines',
      description:
        'Insert lines into a graph. By default they go at the end. With `group`, they go at the end of that group (created at the insert position if it doesn’t exist).',
      inputSchema: {
        graph_id: id,
        lines: z.array(z.string()).min(1).max(500),
        after_line: z.number().int().min(0).optional().describe('Insert after this line number; 0 = at the top. Default: at the end.'),
        group: z.string().optional().describe('Name of a group to put the lines in'),
      },
    },
    ({ graph_id, lines, after_line, group }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        let at = after_line === undefined ? doc.lines.length : Math.min(after_line, doc.lines.length)
        let header: Line | null = null
        if (group) {
          header = doc.lines.find((l) => l.k === 'g' && l.t === group) ?? null
          if (header) {
            const members = doc.lines.filter((l) => l.group === header)
            at = doc.lines.indexOf(members.at(-1) ?? header) + 1
          } else {
            header = { t: group, k: 'g', group: null }
            doc.lines.splice(at, 0, header)
            at++
          }
        } else if (at > 0 && at < doc.lines.length) {
          // Inserting inside a group (between its lines) puts the new lines in that group.
          const before = doc.lines[at - 1]
          const g = before.k === 'g' ? before : before.group
          if (g && doc.lines[at]?.group === g) header = g
        }
        const added: Line[] = []
        for (const t of lines) added.push(newLine({ ...doc, lines: [...doc.lines, ...added] }, t, header))
        doc.lines.splice(at, 0, ...added)
        return save(row, doc, `Added ${added.length} line${added.length === 1 ? '' : 's'}.`)
      }),
  )

  server.registerTool(
    'update_line',
    {
      title: 'Change a line',
      description: 'Change one line’s text, color or visibility. For a group header, `text` renames the group and `hidden` hides all its lines.',
      inputSchema: {
        graph_id: id,
        line: lineNo,
        text: z.string().optional(),
        color: color.optional(),
        hidden: z.boolean().optional(),
        show_basis: z.boolean().optional().describe('For a matrix line: draw its basis vectors'),
      },
    },
    ({ graph_id, line, text: t, color: c, hidden, show_basis }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        const l = checkLine(doc, line)
        if (t !== undefined) l.t = t
        if (c !== undefined && l.k !== 'g') l.c = c
        if (hidden !== undefined) {
          if (hidden) l.h = 1
          else delete l.h
        }
        if (show_basis !== undefined && l.k !== 'g') {
          if (show_basis) l.b = 1
          else delete l.b
        }
        return save(row, doc, `Changed line ${line}.`)
      }),
  )

  server.registerTool(
    'delete_lines',
    {
      title: 'Delete lines',
      description: 'Delete lines by number. Deleting a group header keeps its lines (they leave the group).',
      inputSchema: { graph_id: id, lines: z.array(lineNo).min(1) },
      annotations: { destructiveHint: true },
    },
    ({ graph_id, lines }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        for (const n of lines) checkLine(doc, n)
        const gone = new Set(lines.map((n) => doc.lines[n - 1]))
        doc.lines = doc.lines.filter((l) => !gone.has(l))
        for (const l of doc.lines) if (l.group && gone.has(l.group)) l.group = null
        if (!doc.lines.length) doc.lines.push(newLine(doc, ''))
        return save(row, doc, `Deleted ${gone.size} line${gone.size === 1 ? '' : 's'}.`)
      }),
  )

  server.registerTool(
    'replace_lines',
    {
      title: 'Rewrite a graph',
      description:
        'Replace all lines of a graph at once. Lines whose text is unchanged keep their color; groups are removed. Prefer add_lines / update_line for small changes.',
      inputSchema: { graph_id: id, lines: z.array(z.string()).max(1000) },
      annotations: { destructiveHint: true },
    },
    ({ graph_id, lines }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        const old = new Map(doc.lines.filter((l) => l.k !== 'g').map((l) => [l.t.trim(), l]))
        const next: Doc = { ...doc, lines: [] }
        for (const t of lines.length ? lines : ['']) {
          const prev = old.get(t.trim())
          next.lines.push(prev ? { ...prev, t, group: null } : newLine(next, t))
        }
        return save(row, next, `Replaced all lines (${next.lines.length}).`)
      }),
  )

  server.registerTool(
    'update_graph_settings',
    {
      title: 'Graph settings',
      description: 'Rename a graph or change its angle unit, view (auto / 2d / 3d) or 3D projection.',
      inputSchema: {
        graph_id: id,
        name: z.string().min(1).max(120).optional(),
        angle: z.enum(['deg', 'rad']).optional(),
        view: z.enum(['auto', '2d', '3d']).optional(),
        projection: z.enum(['persp', 'ortho']).optional(),
      },
    },
    ({ graph_id, name, angle, view, projection }) =>
      run(() => {
        const { row, doc } = load(graph_id)
        if (angle) doc.angle = angle
        if (view) doc.view = view
        if (projection) doc.projection = projection
        return save(row, doc, 'Settings updated.', name ? { name } : {})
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
