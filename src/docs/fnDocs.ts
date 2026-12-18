// Prose and live examples for the function reference. The list of functions
// itself comes from BUILTINS, so a new builtin shows up in the docs (in the
// "More" group) even before it gets an entry here.
//
// `text` uses a tiny markup: `code` in backticks.

import { BUILTINS } from '@/lang/builtins'
import type { Example } from './examples'

export type GroupId = 'constructors' | 'vectors' | 'planes' | 'matrices' | 'scalars' | 'more'

export const GROUPS: { id: GroupId; title: string; intro: string }[] = [
  { id: 'constructors', title: 'Constructors', intro: 'Make drawable objects out of numbers and vectors.' },
  { id: 'vectors', title: 'Vector operations', intro: 'Products, lengths, angles and projections. Arguments may be vectors or points.' },
  { id: 'planes', title: 'Planes & lines', intro: 'A plane (3D) or line (2D) is stored as N·X + d = 0.' },
  {
    id: 'matrices',
    title: 'Matrices & transforms',
    intro: 'Matrix helpers and the standard transform matrices. Combine them with `*`.',
  },
  { id: 'scalars', title: 'Scalar math', intro: 'Ordinary functions of numbers. Trigonometry follows the deg/rad toggle.' },
  { id: 'more', title: 'More', intro: 'Functions without a detailed entry yet.' },
]

export interface FnDoc {
  group: GroupId
  text: string
  formula?: string
  examples: Example[]
}

const ex = (...lines: string[]): Example => ({ lines })

export const FN_DOCS: Record<string, FnDoc> = {
  // ── constructors ──
  point: {
    group: 'constructors',
    text: 'A location in space, drawn as a dot. Takes 2 or 3 numbers, or a single vector. Points follow affine rules: `P − Q` is a vector, `P + v` is a point.',
    examples: [ex('P = point(1, 2, 3)', 'Q = point((2, -1, 0))', 'v = P - Q', 'P.z')],
  },
  vec: {
    group: 'constructors',
    text: 'The position vector of a point: the arrow from the origin to it. Use it to do vector math on a point.',
    examples: [ex('P = point(2, 1, 1)', 'v = vec(P)', 'normalize(v)')],
  },
  dir: {
    group: 'constructors',
    text: 'Marks a vector as a pure direction. A matrix with an extra column (like `translate`) applies a direction with w = 0, so translation is ignored, while points and plain vectors get w = 1.',
    formula: '[ M | t ] · (x, y, z, 0) = M·(x, y, z)',
    examples: [ex('T = translate(3, 0, 0)', 'P = point(1, 1, 0)', 'T * P', 'T * (1, 1, 0)', 'T * dir((1, 1, 0))')],
  },
  arrow: {
    group: 'constructors',
    text: 'The vector `v` drawn starting at point `P` instead of the origin. A matrix moves the base as a point and turns the direction as a `dir`.',
    examples: [ex('P = point(1, 1, 0)', 'v = (1, 1, 2)', 'w = arrow(P, v)', 'length(w)')],
  },
  segment: {
    group: 'constructors',
    text: 'The straight piece between two points. Matrices transform both ends; `length` measures it.',
    examples: [ex('A = point(-1, 0, 0)', 'B = point(2, 2, 1)', 's = segment(A, B)', 'length(s)', 'mid = (A + B) / 2')],
  },

  label: {
    group: 'constructors',
    text: 'Text drawn next to a point in the line\'s color — no dot (add a `point` if you want one). By default it starts just right of the point, a little below, so it doesn\'t cover a dot or its name; the optional third argument moves it: `"left"`, `"above"`, `"below"` or `"center"`. The text can be anything: plain `"…"`, joined with `+`, or a template in backticks with `${x}` inside, which updates with sliders. `\\n` starts a new line.',
    examples: [
      ex('v = (2, 1)', 'arrow(point(0, 0), v)', 'label(v + (0, 0.5), `|v| = ${length(v)}`)'),
      ex('A = point(0, 0, 0)', 'B = point(2, 1, 1)', 'segment(A, B)', 'label((A + B) / 2, "d = " + distance(A, B), "above")'),
      ex('P = point(1, 1)', 'label(P, "right")', 'label(P, "left", "left")', 'label(P, "above", "above")', 'label(P, "below", "below")'),
    ],
  },

  // ── vector operations ──
  dot: {
    group: 'vectors',
    text: 'The dot product. Zero means perpendicular; the sign tells whether the angle is acute or obtuse.',
    formula: 'a·b = a₁b₁ + a₂b₂ + a₃b₃ = |a| |b| cos θ',
    examples: [ex('a = (1, 2, 0)', 'b = (3, -1, 2)', 'dot(a, b)', 'dot(a, a) - length(a)^2')],
  },
  cross: {
    group: 'vectors',
    text: 'In 3D, a vector perpendicular to both arguments, with length equal to the area of the parallelogram they span (right-hand rule). In 2D, that signed area as a number.',
    formula: 'a × b = (a₂b₃ − a₃b₂, a₃b₁ − a₁b₃, a₁b₂ − a₂b₁)',
    examples: [ex('a = (2, 0, 0)', 'b = (1, 1.5, 0)', 'n = cross(a, b)', 'dot(n, a)', 'cross((2, 0), (1, 1))')],
  },
  normalize: {
    group: 'vectors',
    text: 'The unit vector pointing the same way. Fails on the zero vector. An arrow keeps its base point.',
    formula: 'v̂ = v / |v|',
    examples: [ex('v = (3, 4, 0)', 'u = normalize(v)', 'length(u)')],
  },
  length: {
    group: 'vectors',
    text: 'Euclidean length of a vector, arrow or segment (the absolute value of a number).',
    formula: '|v| = √(v·v)',
    examples: [ex('v = (1, 2, 2)', 'length(v)', 'length(segment(point(0, 0), point(3, 4)))', 'length(-3)')],
  },
  distance: {
    group: 'vectors',
    text: 'Distance between two points.',
    formula: 'distance(A, B) = |B − A|',
    examples: [ex('A = point(1, 1)', 'B = point(4, 5)', 'distance(A, B)', 's = segment(A, B)')],
  },
  angle: {
    group: 'vectors',
    text: 'The unsigned angle between two vectors, from 0 to 180° (or π), in the current angle unit.',
    formula: 'θ = acos( a·b / (|a| |b|) )',
    examples: [ex('a = (1, 0, 0)', 'b = (1, 1, 0)', 'angle(a, b)', 'angle(a, -b)')],
  },
  mul: {
    group: 'vectors',
    text: 'Element-wise (Hadamard) product of two vectors or two same-size matrices. Plain `*` between two vectors is an error, because it could mean dot, cross or this.',
    formula: 'mul(a, b) = (a₁b₁, a₂b₂, …)',
    examples: [ex('mul((1, 2, 3), (2, 2, 0.5))', 'mul([[1, 2], [3, 4]], [[0, 1], [1, 0]])')],
  },
  project: {
    group: 'vectors',
    text: 'The component of `v` along the direction of `onto`. What remains, `v − project(v, u)`, is perpendicular to `u`.',
    formula: 'proj_u v = (v·u / u·u) u',
    examples: [ex('v = (2, 3)', 'u = (3, 1)', 'p = project(v, u)', 'r = v - p', 'dot(r, u)')],
  },
  reflect: {
    group: 'vectors',
    text: 'Mirror `v` across the line (2D) or plane (3D) through the origin with the given normal. Points stay points. A point reflected in a `plane` uses the actual plane, offset included; a vector only flips its direction (vectors have no position).',
    formula: 'reflect(v, n) = v − 2 (v·n / n·n) n      reflect(P, plane) = P − 2 (N·P + d) / (N·N) · N',
    examples: [
      ex('v = (2, 1)', 'n = (0, 1)', 'reflect(v, n)', 'P = point(1, 2)', 'reflect(P, (1, -1))'),
      ex('pl = plane((0, 0, 1), -2)', 'P = point(1, 1, 0.5)', 'Q = reflect(P, pl)', 'segment(P, Q)'),
    ],
  },

  // ── planes & lines ──
  plane: {
    group: 'planes',
    text: 'All points X with `dot(N, X) + offset = 0`. The second argument may also be a point the plane passes through. With a 2D normal this is a line. Drawn as a translucent square with its normal.',
    formula: 'N·X + d = 0      plane(N, P):  d = −N·P',
    examples: [ex('N = (0, 0, 1)', 'pl = plane(N, -2)', 'P = point(1, 1, 1)', 'pl2 = plane((1, 1, 0), P)')],
  },
  line: {
    group: 'planes',
    text: 'A line in 2D, written like a plane: normal and offset, or normal and a point on it. The line runs perpendicular to the normal.',
    formula: 'n₁x + n₂y + d = 0',
    examples: [ex('L = line((1, -1), 1)', 'P = point(2, 0)', 'L2 = line((1, 1), P)', 'signedDistance(L, P)')],
  },
  signedDistance: {
    group: 'planes',
    text: 'How far a point is from a plane or line, positive on the side the normal points to. The normal does not need to be unit length.',
    formula: 'dist = (N·P + d) / |N|',
    examples: [ex('pl = plane((0, 0, 2), -2)', 'A = point(0, 0, 3)', 'B = point(1, 0, -1)', 'signedDistance(pl, A)', 'signedDistance(pl, B)')],
  },
  intersect: {
    group: 'planes',
    text: 'The point where a segment crosses a plane (or a 2D line). If the segment does not reach it the result is "none", and lines using it report that instead of a value. Arguments may come in either order.',
    formula: 'X = A + t (B − A),   t = f(A) / (f(A) − f(B)),   f(P) = N·P + d',
    examples: [
      ex('pl = plane((0, 0, 1), -1)', 'A = point(-1, 0, 0)', 'B = point(2, 1, 3)', 's = segment(A, B)', 'X = intersect(s, pl)'),
    ],
  },

  // ── matrices & transforms ──
  transpose: {
    group: 'matrices',
    text: 'Swap rows and columns: an m×n matrix becomes n×m. For a rotation the transpose is also the inverse.',
    formula: '(Mᵀ)ᵢⱼ = Mⱼᵢ',
    examples: [ex('A = [[1, 2, 3], [4, 5, 6]]', 'transpose(A)', 'R = rotZ(30)', 'transpose(R) * R')],
  },
  inverse: {
    group: 'matrices',
    text: 'The matrix that undoes `M`. Fails if `M` is not square or is singular (determinant 0). `M^-1` is the same thing.',
    formula: 'M⁻¹ M = M M⁻¹ = I',
    examples: [ex('A = [[2, 1], [1, 3]]', 'B = inverse(A)', 'B * A', 'A^-1')],
  },
  det: {
    group: 'matrices',
    text: 'The determinant: how much the matrix scales area (2D) or volume (3D). Negative means it flips orientation; 0 means it squashes space flat and has no inverse.',
    formula: 'det [[a, b], [c, d]] = ad − bc',
    examples: [ex('det([[2, 0], [0, 3]])', 'det(rotZ(40))', 'det(scale(1, -1))', 'det([[1, 2], [2, 4]])')],
  },
  identity: {
    group: 'matrices',
    text: 'The n×n identity matrix: ones on the diagonal. It leaves every vector unchanged.',
    examples: [ex('I = identity(3)', 'I * (1, 2, 3)')],
  },
  rotX: {
    group: 'matrices',
    text: 'Rotation about the X axis, counter-clockwise when looking from +X toward the origin.',
    formula: '[[1, 0, 0], [0, cos a, −sin a], [0, sin a, cos a]]',
    examples: [{ lines: ['a = 30', 'R = rotX(a)', 'R * (0, 1, 0)'], basis: ['R'] }],
  },
  rotY: {
    group: 'matrices',
    text: 'Rotation about the Y axis.',
    formula: '[[cos a, 0, sin a], [0, 1, 0], [−sin a, 0, cos a]]',
    examples: [{ lines: ['a = 30', 'R = rotY(a)', 'R * (0, 0, 1)'], basis: ['R'] }],
  },
  rotZ: {
    group: 'matrices',
    text: 'Rotation about the Z axis (the vertical axis): turns the XY plane counter-clockwise.',
    formula: '[[cos a, −sin a, 0], [sin a, cos a, 0], [0, 0, 1]]',
    examples: [{ lines: ['a = 30', 'R = rotZ(a)', 'R * (1, 0, 0)'], basis: ['R'] }],
  },
  rot: {
    group: 'matrices',
    text: '2×2 rotation of the plane, counter-clockwise.',
    formula: '[[cos a, −sin a], [sin a, cos a]]',
    examples: [{ lines: ['t = 60', 'R = rot(t)', 'v = R * (2, 0)'], basis: ['R'] }],
  },
  scale: {
    group: 'matrices',
    text: 'A diagonal matrix that stretches each axis by its own factor. Takes 2 or 3 numbers, or one vector.',
    formula: 'scale(sx, sy) = [[sx, 0], [0, sy]]',
    examples: [{ lines: ['S = scale(2, 0.5)', 'S * (1, 1)', 'scale((1, 2, 3))'], basis: ['S'] }],
  },
  translate: {
    group: 'matrices',
    text: 'A homogeneous translation: 3×3 for 2D, 4×4 for 3D. It moves points and plain vectors (w = 1) but not `dir(v)` (w = 0). Multiplying it with a 3×3 rotation gives a combined 4×4 transform.',
    formula: '[[1, 0, 0, tx], [0, 1, 0, ty], [0, 0, 1, tz], [0, 0, 0, 1]]',
    examples: [
      {
        lines: ['T = translate(1, 2, 0)', 'T * point(0, 0, 0)', 'T * dir((1, 0, 0))', 'M = T * rotZ(90)', 'M * point(1, 0, 0)'],
        basis: ['M'],
      },
    ],
  },
  apply: {
    group: 'matrices',
    text: 'Function form of `M * v`, with the same homogeneous rules.',
    examples: [ex('M = rot(90)', 'apply(M, (1, 0))', 'M * (1, 0)')],
  },

  // ── scalar math ──
  sin: { group: 'scalars', text: 'Sine of an angle.', examples: [ex('sin(30)', 'sin(90)')] },
  cos: { group: 'scalars', text: 'Cosine of an angle.', examples: [ex('cos(60)', 'cos(180)')] },
  tan: { group: 'scalars', text: 'Tangent of an angle.', formula: 'tan x = sin x / cos x', examples: [ex('tan(45)')] },
  asin: { group: 'scalars', text: 'Inverse sine; the result is an angle in the current unit.', examples: [ex('asin(0.5)', 'sin(asin(0.3))')] },
  acos: { group: 'scalars', text: 'Inverse cosine; the result is an angle in the current unit.', examples: [ex('acos(0)', 'acos(-1)')] },
  atan: { group: 'scalars', text: 'Inverse tangent, between −90° and 90°.', examples: [ex('atan(1)')] },
  atan2: {
    group: 'scalars',
    text: 'The angle of the point (x, y) measured from the +X axis, in (−180°, 180°]. Unlike `atan(y / x)` it knows the quadrant. Note the order: y first.',
    examples: [ex('atan2(1, -1)', 'atan(1 / -1)', 'v = (-1, -1)', 'atan2(v.y, v.x)')],
  },
  sqrt: { group: 'scalars', text: 'Square root.', examples: [ex('sqrt(2)', 'sqrt(dot((3, 4), (3, 4)))')] },
  abs: { group: 'scalars', text: 'Absolute value.', examples: [ex('abs(-2.5)')] },
  exp: { group: 'scalars', text: 'The exponential function.', formula: 'exp(x) = eˣ', examples: [ex('exp(1)', 'exp(2) - e^2')] },
  ln: { group: 'scalars', text: 'Natural logarithm (base e).', examples: [ex('ln(e^3)', 'ln(10)')] },
  log: { group: 'scalars', text: 'Base-10 logarithm.', examples: [ex('log(1000)', 'log(2)')] },
  floor: { group: 'scalars', text: 'Round down to an integer.', examples: [ex('floor(2.7)', 'floor(-2.7)')] },
  ceil: { group: 'scalars', text: 'Round up to an integer.', examples: [ex('ceil(2.1)', 'ceil(-2.1)')] },
  round: { group: 'scalars', text: 'Round to the nearest integer (halves round up).', examples: [ex('round(2.5)', 'round(-2.5)', 'round(2.49)')] },
  sign: { group: 'scalars', text: '−1 for negative numbers, 1 for positive, 0 for zero.', examples: [ex('sign(-3)', 'sign(0)', 'sign(0.2)')] },
  min: { group: 'scalars', text: 'The smallest of any number of arguments.', examples: [ex('min(3, -1, 2)')] },
  max: { group: 'scalars', text: 'The largest of any number of arguments.', examples: [ex('max(3, -1, 2)')] },
}

export interface RefEntry {
  name: string
  sig: string
  /** Short description from BUILTINS. */
  doc: string
  fn?: FnDoc
}

/** Every builtin, grouped in display order. */
export function referenceGroups(): { id: GroupId; title: string; intro: string; entries: RefEntry[] }[] {
  const byGroup = new Map<GroupId, RefEntry[]>(GROUPS.map((g) => [g.id, []]))
  // FN_DOCS order inside a group; builtins without an entry go to "more".
  const order = Object.keys(FN_DOCS)
  const names = Object.keys(BUILTINS).sort((a, b) => rank(a) - rank(b))
  function rank(n: string) {
    const i = order.indexOf(n)
    return i < 0 ? order.length : i
  }
  for (const name of names) {
    const b = BUILTINS[name]
    const fn = FN_DOCS[name]
    byGroup.get(fn?.group ?? 'more')!.push({ name, sig: b.sig, doc: b.doc, fn })
  }
  return GROUPS.map((g) => ({ ...g, entries: byGroup.get(g.id)! })).filter((g) => g.entries.length > 0)
}

/** Anchor id of a function's entry. */
export const fnAnchor = (name: string) => `fn-${name}`
