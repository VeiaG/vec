// Built-in example documents.

export interface Example {
  title: string
  lines: string[]
}

export const EXAMPLES: Example[] = [
  {
    title: 'Vectors & cross product',
    lines: [
      'a = 30',
      'v = (3, 1, 0)',
      'u = rotZ(a) * (0, 2, 1)',
      'n = cross(v, u)',
      'P = point(1, 2, 2)',
      'arrow(P, normalize(v))',
      'angle(v, u)',
    ],
  },
  {
    title: 'Plane, segment, intersection',
    lines: [
      'h = 1',
      'N = (0.3, 0.2, 1)',
      'pl = plane(N, -h)',
      'A = point(-2, -1, -1)',
      'B = point(2, 2, 3)',
      's = segment(A, B)',
      'X = intersect(s, pl)',
      'signedDistance(pl, B)',
    ],
  },
  {
    title: 'Rotation matrix basis',
    lines: [
      'a = 40',
      'M = [[1, 0, 0], [0, cos(a), -sin(a)], [0, sin(a), cos(a)]]',
      'R = rotZ(a) * M',
      'v = (2, 1, 1)',
      'Rv = R * v',
      'det(R)',
      'transpose(R) * R',
    ],
  },
  {
    title: '2D transforms',
    lines: [
      't = 45',
      'k = 1.5',
      'A = scale(k, 1) * rot(t)',
      'v = (2, 1)',
      'Av = A * v',
      'L = line((1, -1), 1)',
      'reflect(v, (1, -1))',
      'T = translate(1, 2)',
      'T * point(1, 0)',
    ],
  },
  {
    title: 'Your own functions',
    lines: [
      '// f(params) = expression defines a function',
      'proj(a, b) = dot(a, b) / dot(b, b) * b',
      'perp(a, b) = a - proj(a, b)',
      'R(a) = rotZ(a)',
      't = 30',
      'v = (2, 1, 1)',
      'u = R(t) * (1, 0, 0)',
      'p = proj(v, u)',
      'arrow(point(p), perp(v, u))',
    ],
  },
]
