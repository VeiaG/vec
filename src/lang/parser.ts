// Tokenizer + Pratt parser for definition lines like `v = (1, 2*a, 3)`.

export class ParseError extends Error {
  pos: number
  constructor(message: string, pos: number) {
    super(message)
    this.pos = pos
  }
}

// ───────────────────────── tokens ─────────────────────────

export type TokenType = 'num' | 'ident' | 'op' | 'eof'
export interface Token {
  type: TokenType
  text: string
  pos: number
  value?: number
}

const OPS = new Set(['+', '-', '*', '/', '^', '(', ')', '[', ']', ',', '=', '.'])
// Pretty-input aliases people tend to type.
const OP_ALIASES: Record<string, string> = { '×': '*', '·': '*', '−': '-', '÷': '/' }

const isIdentStart = (c: string) => /[\p{L}_]/u.test(c)
const isIdentPart = (c: string) => /[\p{L}\p{N}_']/u.test(c)

export function tokenize(src: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    // Numbers: 12, 1.5, .5, 1e-3
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i))
    if (num && (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] ?? '')))) {
      out.push({ type: 'num', text: num[0], pos: i, value: Number(num[0]) })
      i += num[0].length
      continue
    }
    if (isIdentStart(c)) {
      let j = i + 1
      while (j < src.length && isIdentPart(src[j])) j++
      out.push({ type: 'ident', text: src.slice(i, j), pos: i })
      i = j
      continue
    }
    const op = OP_ALIASES[c] ?? c
    if (OPS.has(op)) {
      out.push({ type: 'op', text: op, pos: i })
      i++
      continue
    }
    throw new ParseError(`unexpected character '${c}'`, i)
  }
  out.push({ type: 'eof', text: '', pos: src.length })
  return out
}

// ───────────────────────── AST ─────────────────────────

export type Node =
  | { type: 'num'; value: number; pos: number }
  | { type: 'name'; name: string; pos: number }
  | { type: 'unary'; op: '-' | '+'; arg: Node; pos: number }
  | { type: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: Node; right: Node; pos: number }
  | { type: 'call'; callee: string; args: Node[]; pos: number }
  | { type: 'tuple'; items: Node[]; pos: number }
  | { type: 'matrix'; rows: Node[][]; pos: number }
  | { type: 'member'; object: Node; prop: string; pos: number }

// Binding powers: higher binds tighter.
const INFIX_BP: Record<string, [number, number]> = {
  '+': [10, 11],
  '-': [10, 11],
  '*': [20, 21],
  '/': [20, 21],
  '^': [41, 40], // right-associative: 2^3^2 = 2^(3^2)
}
const PREFIX_BP = 30 // so -a^2 = -(a^2) but -a*b = (-a)*b
const POSTFIX_BP = 50 // calls and .x member access

class Parser {
  private i = 0
  private toks: Token[]
  constructor(toks: Token[]) {
    this.toks = toks
  }

  peek(): Token {
    return this.toks[this.i]
  }
  next(): Token {
    return this.toks[this.i++]
  }
  isOp(text: string): boolean {
    const t = this.peek()
    return t.type === 'op' && t.text === text
  }
  expect(text: string, what = `'${text}'`): Token {
    const t = this.peek()
    if (t.type === 'op' && t.text === text) return this.next()
    throw new ParseError(`expected ${what} but found ${describe(t)}`, t.pos)
  }

  /** Pratt loop: parse a prefix expression, then fold infix operators while they bind tighter than minBp. */
  expr(minBp = 0): Node {
    let left = this.prefix()
    for (;;) {
      const t = this.peek()
      // Postfix: member access  v.x
      if (t.type === 'op' && t.text === '.' && POSTFIX_BP >= minBp) {
        this.next()
        const id = this.next()
        if (id.type !== 'ident') throw new ParseError(`expected a component name after '.'`, id.pos)
        left = { type: 'member', object: left, prop: id.text, pos: t.pos }
        continue
      }
      if (t.type === 'op' && t.text in INFIX_BP) {
        const [lbp, rbp] = INFIX_BP[t.text]
        if (lbp < minBp) break
        this.next()
        const right = this.expr(rbp)
        left = { type: 'binary', op: t.text as '+', left, right, pos: t.pos }
        continue
      }
      // Implicit multiplication: `2a`, `2(1,2)`, `3 cos(a)` — only right after a number literal.
      if (left.type === 'num' && (t.type === 'ident' || (t.type === 'op' && t.text === '(')) && 20 >= minBp) {
        const right = this.expr(21)
        left = { type: 'binary', op: '*', left, right, pos: t.pos }
        continue
      }
      break
    }
    return left
  }

  prefix(): Node {
    const t = this.next()
    if (t.type === 'num') return { type: 'num', value: t.value!, pos: t.pos }
    if (t.type === 'ident') {
      if (this.isOp('(')) {
        this.next()
        const args = this.list(')')
        return { type: 'call', callee: t.text, args, pos: t.pos }
      }
      return { type: 'name', name: t.text, pos: t.pos }
    }
    if (t.type === 'op') {
      if (t.text === '-' || t.text === '+') {
        return { type: 'unary', op: t.text, arg: this.expr(PREFIX_BP), pos: t.pos }
      }
      if (t.text === '(') {
        // `(x)` groups, `(x, y, …)` is a tuple (vector literal).
        const items = this.list(')')
        if (items.length === 0) throw new ParseError('empty parentheses', t.pos)
        return items.length === 1 ? items[0] : { type: 'tuple', items, pos: t.pos }
      }
      if (t.text === '[') return this.matrix(t.pos)
    }
    throw new ParseError(t.type === 'eof' ? 'expression is incomplete' : `unexpected ${describe(t)}`, t.pos)
  }

  /** Comma-separated expressions up to `close`. */
  list(close: string): Node[] {
    const items: Node[] = []
    if (this.isOp(close)) {
      this.next()
      return items
    }
    for (;;) {
      items.push(this.expr())
      if (this.isOp(',')) {
        this.next()
        continue
      }
      this.expect(close, `',' or '${close}'`)
      return items
    }
  }

  /** `[[a, b], [c, d]]` — a list of bracketed rows. */
  matrix(pos: number): Node {
    const rows: Node[][] = []
    for (;;) {
      this.expect('[', "'[' to start a matrix row")
      rows.push(this.list(']'))
      if (this.isOp(',')) {
        this.next()
        continue
      }
      this.expect(']', "',' or ']'")
      break
    }
    return { type: 'matrix', rows, pos }
  }
}

function describe(t: Token): string {
  if (t.type === 'eof') return 'end of input'
  return `'${t.text}'`
}

export interface ParsedLine {
  /** Defined name, if the line has the form `name = expr` or `name(a, b) = expr`. */
  name?: string
  /** Parameter names when the line defines a function: `f(a, b) = expr`. */
  params?: string[]
  expr: Node
}

const isOp = (t: Token | undefined, text: string) => t?.type === 'op' && t.text === text

/**
 * If the tokens start with a function head `name(p1, p2, …) =`, return the
 * parameter names and the index after '='. Anything else (e.g. the call
 * `f(1, 2)` or `f(x) + 1`) is left to the expression parser.
 */
function functionHead(toks: Token[]): { params: string[]; next: number } | null {
  if (toks[0].type !== 'ident' || !isOp(toks[1], '(')) return null
  const params: string[] = []
  let i = 2
  if (!isOp(toks[i], ')')) {
    for (;;) {
      if (toks[i]?.type !== 'ident') return null
      params.push(toks[i].text)
      i++
      if (isOp(toks[i], ',')) i++
      else break
    }
  }
  if (!isOp(toks[i], ')') || !isOp(toks[i + 1], '=')) return null
  const seen = new Set<string>()
  for (const [k, p] of params.entries()) {
    if (seen.has(p)) throw new ParseError(`parameter '${p}' appears twice`, toks[2 + 2 * k].pos)
    seen.add(p)
  }
  return { params, next: i + 2 }
}

/** Parse one sidebar line: `name = expr`, `name(a, b) = expr`, or a bare expression. */
export function parseLine(src: string): ParsedLine {
  const toks = tokenize(src)
  let name: string | undefined
  let params: string[] | undefined
  let start = 0
  const head = functionHead(toks)
  if (head) {
    name = toks[0].text
    params = head.params
    start = head.next
  } else if (toks[0].type === 'ident' && isOp(toks[1], '=')) {
    name = toks[0].text
    start = 2
  }
  if (toks[start].type === 'eof') {
    throw new ParseError(name ? `'${name}' needs a value after '='` : 'empty expression', toks[start].pos)
  }
  const p = new Parser(toks.slice(start))
  const expr = p.expr()
  const rest = p.peek()
  if (rest.type !== 'eof') {
    if (rest.type === 'op' && rest.text === '=') throw new ParseError("only one '=' is allowed, as in `name = value`", rest.pos)
    throw new ParseError(`unexpected ${describe(rest)}`, rest.pos)
  }
  return { name, params, expr }
}

/** Names of all functions an expression calls. */
export function calledNames(n: Node, out = new Set<string>()): Set<string> {
  switch (n.type) {
    case 'call':
      out.add(n.callee)
      n.args.forEach((a) => calledNames(a, out))
      break
    case 'unary':
      calledNames(n.arg, out)
      break
    case 'binary':
      calledNames(n.left, out)
      calledNames(n.right, out)
      break
    case 'tuple':
      n.items.forEach((a) => calledNames(a, out))
      break
    case 'matrix':
      n.rows.forEach((r) => r.forEach((a) => calledNames(a, out)))
      break
    case 'member':
      calledNames(n.object, out)
      break
  }
  return out
}

/** All variable names an expression refers to (function names excluded). */
export function freeNames(n: Node, out = new Set<string>()): Set<string> {
  switch (n.type) {
    case 'name':
      out.add(n.name)
      break
    case 'unary':
      freeNames(n.arg, out)
      break
    case 'binary':
      freeNames(n.left, out)
      freeNames(n.right, out)
      break
    case 'call':
      n.args.forEach((a) => freeNames(a, out))
      break
    case 'tuple':
      n.items.forEach((a) => freeNames(a, out))
      break
    case 'matrix':
      n.rows.forEach((r) => r.forEach((a) => freeNames(a, out)))
      break
    case 'member':
      freeNames(n.object, out)
      break
  }
  return out
}
