// Table of contents: the guide's headings plus every function of the reference.

import { BUILTINS } from '@/lang/builtins'
import { FN_DOCS, fnAnchor, referenceGroups } from './fnDocs'

export interface TocEntry {
  id: string
  title: string
  /** 1 = section, 2 = subsection, 3 = function. */
  level: 1 | 2 | 3
  /** Extra text the search matches against (lower-case). */
  search: string
  /** Page (top-level section id) the entry lives on; filled in below. */
  page: string
}

export const REF_GROUPS = referenceGroups()
export const groupAnchor = (id: string) => `group-${id}`

const s = (id: string, title: string, level: 1 | 2 = 2): TocEntry => ({ id, title, level, search: title.toLowerCase(), page: '' })

/** Guide headings in page order; the reference is spliced in after `reference`. */
const GUIDE: TocEntry[] = [
  s('getting-started', 'Getting started', 1),
  s('lines', 'Lines and names'),
  s('sliders', 'Sliders'),
  s('order', 'Any order'),
  s('notes', 'Notes'),
  s('groups', 'Groups'),
  s('errors', 'Errors and cycles'),
  s('syntax', 'Syntax', 1),
  s('operators', 'Numbers and operators'),
  s('implicit', 'Implicit multiplication'),
  s('literals', 'Vectors and matrices'),
  s('components', 'Components .x .y .z .w'),
  s('constants', 'Constants'),
  s('text', 'Text and labels'),
  s('types', 'Types', 1),
  s('affine', 'Points and vectors'),
  s('arrows', 'Arrows and segments'),
  s('matrix-vector', 'Matrix × vector'),
  s('composition', 'Composing transforms'),
  s('powers', 'Matrix powers'),
  s('planes-lines', 'Planes and lines'),
  s('none', 'No value'),
  s('functions', 'Your own functions', 1),
  s('fn-define', 'Defining a function'),
  s('fn-compose', 'Functions using functions'),
  s('fn-scope', 'Parameters and globals'),
  s('fn-errors', 'Function errors'),
  s('angles', 'Angles', 1),
  s('reference', 'Function reference', 1),
]

const VIEWPORT: TocEntry[] = [
  s('viewport', 'Viewport', 1),
  s('space', '2D, 3D and Auto'),
  s('projection', 'Perspective and orthographic'),
  s('coordinates', 'Which way is up'),
  s('view-cube', 'View cube'),
  s('menus', 'Right-click menus'),
  s('hover', 'Hover and colors'),
  s('basis', 'Matrix basis'),
  s('sharing', 'Sharing'),
  s('cloud', 'Accounts and AI', 1),
  s('cloud-graphs', 'Cloud graphs'),
  s('mcp', 'AI assistants (MCP)'),
  s('keyboard', 'Keyboard', 1),
]

export const TOC: TocEntry[] = [
  ...GUIDE,
  ...REF_GROUPS.flatMap((g) => [
    s(groupAnchor(g.id), g.title),
    ...g.entries.map(
      (e): TocEntry => ({
        id: fnAnchor(e.name),
        title: e.name,
        level: 3,
        search: [e.name, e.sig, BUILTINS[e.name].doc, FN_DOCS[e.name]?.text ?? ''].join(' ').toLowerCase(),
        page: '',
      }),
    ),
  ]),
  ...VIEWPORT,
]

// Every top-level section is its own page; entries below a section belong to it.
let page = ''
for (const e of TOC) {
  if (e.level === 1) page = e.id
  e.page = page
}

/** Pages in reading order. */
export const PAGES = TOC.filter((e) => e.level === 1).map((e) => ({ id: e.id, title: e.title }))

const PAGE_OF = new Map(TOC.map((e) => [e.id, e.page]))

/** The page an anchor is on (unknown anchors → first page). */
export const pageOf = (id: string) => PAGE_OF.get(id) ?? PAGES[0].id
