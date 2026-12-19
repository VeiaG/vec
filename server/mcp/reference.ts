// The language as an agent needs it: a short syntax guide plus every built-in function,
// generated from the same data as the /docs reference, so it never goes stale.

import { referenceGroups } from '../../src/docs/fnDocs.ts'

export const SYNTAX = `# Vec language

A graph is a list of lines. Each line is one of:
- a definition \`name = expression\` (the name labels the object in the picture and can be used in other lines),
- a bare expression (shown and drawn, but has no name),
- a function \`f(a, b) = expression\` (draws nothing; call it like a built-in),
- a note \`// text\` or an empty line (ignored).
Lines may use names defined further down; order doesn't matter. A name can be defined only once, and built-in function names are reserved. Names: a letter or _ followed by letters, digits, _ or ', e.g. v1, P'.

Sliders: \`name = number\` (e.g. \`t = 30\`) becomes a slider in the editor. Use slider names to make a construction move.

Numbers: 12, 1.5, .5, 1e-3. Operators from tightest: ( ) and calls and .x → ^ (right-assoc) → unary - → * / → + -. ×, ·, ÷, − are accepted.
Implicit multiplication only right after a number literal: 2v, 3 cos(60), 2(1, 2), 2pi. Write a * b for names.
Constants: pi (π), e.

Vectors: (1, 2) or (1, 2, 3); components may be expressions. 2D and 3D values are drawn; mixing 2D and 3D is an error.
Matrices: [[1, 0], [0, 1]] — a list of rows; need not be square. M * v (matrix on the left) applies it to a vector, point, arrow or segment. A * B composes (B first). M^k for square matrices; M^-1 is the inverse.
Homogeneous: an (n+1)-column matrix (e.g. translate(…)) applied to an n-vector uses w = 1 for points/vectors and w = 0 for dir(v).
Components: v.x v.y v.z v.w on vectors, points and arrows.

Types and how they draw: number (nothing; a slider if name = number), vector (arrow from origin), point(…) (dot), dir(v) (arrow, ignores translation), arrow(P, v) (arrow from P), matrix (nothing, or its basis vectors when "show basis" is on), plane(N, d) / line(N, d) (plane in 3D, line in 2D: N·X + d = 0), segment(A, B), text, label(P, text) (text in the picture), none (no value, e.g. a missed intersection).
Affine rules: point − point = vector, point ± vector = point, vector ± vector = vector, (A + B) / 2 = midpoint, vector * vector is an error (use dot, cross or mul).

Text: "double quotes", joined with + ("|v| = " + length(v)), or templates in backticks: \`|v| = \${length(v)}\`. \\n breaks a line.
label(P, text[, place]) draws text next to point P; place is "right" (default), "left", "above", "below" or "center".

Picture: values are plain numbers; a graph setting only decides how 3D is drawn (update_graph_settings, \`coordinates\`):
- "z-up" (default): Z points up, right-handed (math, Blender, GeoGebra).
- "y-up": Y points up, right-handed (OpenGL, three.js); +Z points toward the viewer.
- "y-up-left": Y points up, left-handed (Unity, DirectX, many graphics books); +Z points into the screen, so cross(a, b) looks mirrored.
2D always shows the XY plane. Use the convention of the user's book or engine so their numbers look right.

Angles follow the graph's setting (degrees by default; see update_graph_settings).
Errors are per line; lines that depend on a broken line report that too. Unknown names are listed as "undefined" — define them (often as a slider) to fix it.

Colors: each drawn line has a color (#rrggbb). Groups organize lines in the sidebar; names stay global. A group can have a description (shown under its name): use it to say what the group shows instead of a `// comment` line.`

export function functionReference(): string {
  const out: string[] = ['# Built-in functions']
  for (const g of referenceGroups()) {
    out.push('', `## ${g.title}`, g.intro.replace(/`/g, ''))
    for (const e of g.entries) {
      let line = `- ${e.sig} — ${e.doc}`
      const ex = e.fn?.examples[0]?.lines
      if (ex?.length) line += `  e.g. ${ex.slice(0, 3).join('; ')}`
      out.push(line)
    }
  }
  return out.join('\n')
}

export const fullReference = () => `${SYNTAX}\n\n${functionReference()}`
