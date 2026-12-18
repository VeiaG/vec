// Example sheets used by the guide sections of the docs. Kept as plain data
// (no JSX) so they are easy to check: every example must evaluate without
// errors unless it is marked `errors: true`.

import type { AngleMode } from '@/lang/builtins'

export interface Example {
  lines: string[]
  /** Angle unit the example starts in (default degrees). */
  angle?: AngleMode
  /** Names of matrices whose basis vectors are drawn (and enabled in the playground). */
  basis?: string[]
  /** The example deliberately shows error messages. */
  errors?: boolean
  /** Show the deg/rad toggle on this example. */
  angleToggle?: boolean
}

export const EX = {
  first: {
    lines: ['a = 30', 'v = (2, 1, 0)', 'u = rotZ(a) * v', 'n = cross(v, u)', 'angle(v, u)'],
  },
  bare: {
    lines: ['v = (3, 4)', 'length(v)', 'arrow(point(1, -1), v / 2)'],
  },
  slider: {
    lines: ['k = 1.5', 't = 30', 'v = rot(t) * (k, 0)'],
  },
  anyOrder: {
    lines: ['w = u + v', 'u = 2v', 'v = (1, 0.5)'],
  },
  notes: {
    lines: ['// Lines starting with // are notes.', 'v = (1, 2)', '', '// Blank lines are fine too.', 'u = -v'],
  },
  errors: {
    errors: true,
    lines: ['v = (1, 2, 3)', 'u = (1, 2)', 'w = v + u', 'z = 2w', 'q = k * v', 'r = (1, 2'],
  },
  cycle: {
    errors: true,
    lines: ['a = b + 1', 'b = 2c', 'c = a', 'd = 5'],
  },
  operators: {
    lines: ['2 + 3 * 4', '(2 + 3) * 4', '2^3^2', '-2^2', '7 / 2', '1.5e3'],
  },
  implicit: {
    lines: ['a = 3', '2a', '2(1, 2)', '3 cos(60)', '2pi'],
  },
  literals: {
    lines: ['v = (1, 2, 3)', 'M = [[1, 2], [3, 4]]', 'A = [[1, 0, 0, 1], [0, 1, 0, 2], [0, 0, 1, 3]]', 'A * (1, 1, 1)'],
  },
  components: {
    lines: ['v = (4, 5, 6)', 'v.x + v.z', 'P = point(1, 2)', 'P.y', '(rot(90) * (1, 0)).y'],
  },
  constants: {
    lines: ['pi', 'e', 'r = 2', 'area = pi * r^2', 'tau = 2pi'],
  },
  text: {
    lines: [
      'k = 1.5',
      'v = (2, 1)',
      'u = k * v',
      's = "plain text"',
      '"u = " + u',
      '`|u| = ${length(u)}`',
      'label(point(u) + (0, 0.6), `u = ${k}·v`)',
      'arrow(point(0, 0), u)',
    ],
  },
  affine: {
    lines: [
      'A = point(1, 1)',
      'B = point(4, 3)',
      'v = B - A',
      'C = A + 0.5v',
      'mid = (A + B) / 2',
      's = segment(A, B)',
    ],
  },
  arrows: {
    lines: ['P = point(1, 0)', 'w = arrow(P, (1, 1))', 'w2 = rot(90) * w', 'length(w)', 'w + (0, 1)'],
  },
  homogeneous: {
    lines: ['T = translate(2, 1)', 'P = point(1, 1)', 'T * P', 'T * (1, 1)', 'T * dir((1, 1))'],
  },
  compose: {
    basis: ['M'],
    lines: [
      'R = rotZ(45)',
      'T = translate(2, 0, 0)',
      'M = T * R',
      'M * point(1, 0, 0)',
      'N = R * T',
      'N * point(1, 0, 0)',
    ],
  },
  matmul: {
    errors: true,
    lines: ['A = [[1, 2, 3], [4, 5, 6]]', 'B = [[1, 0], [0, 1], [1, 1]]', 'A * B', 'B * A', 'A * A'],
  },
  projective: {
    lines: ['Pr = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 1, 0]]', 'Pr * point(2, 4, 2)', 'Pr * point(2, 4, 4)'],
  },
  powers: {
    basis: ['R'],
    lines: ['R = rot(30)', 'R^3', 'R^-1', 'R^-1 * R', 'R^0'],
  },
  planes: {
    lines: ['N = (0.3, 0.2, 1)', 'pl = plane(N, -1)', 'P = point(1, 1, 2)', 'signedDistance(pl, P)', 'pl2 = plane((1, 0, 0), P)'],
  },
  none: {
    errors: true,
    lines: [
      'pl = plane((0, 0, 1), -2)',
      's = segment(point(0, 0, 0), point(1, 1, 1))',
      'X = intersect(s, pl)',
      'Y = X + (1, 0, 0)',
    ],
  },
  fnDefine: {
    lines: ['proj(a, b) = dot(a, b) / dot(b, b) * b', 'v = (2, 3)', 'u = (4, 1)', 'p = proj(v, u)', 'arrow(point(p), v - p)'],
  },
  fnCompose: {
    lines: [
      'mid(A, B) = (A + B) / 2',
      'centroid(A, B, C) = (A + B + C) / 3',
      'normalOf(A, B, C) = normalize(cross(B - A, C - A))',
      'A = point(2, 0, 0)',
      'B = point(0, 2, 0)',
      'C = point(0, 0, 2)',
      'G = centroid(A, B, C)',
      'arrow(G, normalOf(A, B, C))',
      'segment(A, mid(B, C))',
    ],
  },
  fnTransform: {
    lines: ['t = 30', 'R(a) = rotZ(a) * rotX(20)', 'v = (1, 0, 0)', 'R(t) * v', 'R(t + 90) * v'],
  },
  fnScope: {
    lines: ['k = 2', 'x = 100', 'f(x) = k * x', 'f(3)', 'shift() = (k, k)', 'shift() + (1, 1)'],
  },
  fnErrors: {
    errors: true,
    lines: ['f(a, b) = a + b', 'f(1)', 'g(v) = normalize(v)', 'g((0, 0))', 'f + 1', 'h(2)'],
  },
  angles: {
    angleToggle: true,
    lines: ['a = 90', 'sin(a)', 'rot(a) * (1, 0)', 'angle((1, 0), (1, 1))', 'atan2(1, 1)'],
  },
} satisfies Record<string, Example>
