// Evaluates a whole document: parse every line, resolve names across lines
// (in any order), detect cycles, and report errors per line.

import { MathError } from '@/math'
import { BUILTINS, callBuiltin, CONSTANTS, type Ctx } from './builtins'
import { binary, unaryMinus } from './ops'
import { freeNames, parseLine, ParseError, type Node } from './parser'
import { EvalError, numbersOf, scalar, typeName, vector, type Value } from './values'

export interface LineInput {
  id: string
  text: string
}

export interface LineResult {
  id: string
  name?: string
  value?: Value
  error?: string
  /** Undefined names this line refers to — the UI offers to create sliders for them. */
  missing?: string[]
  /** `name = <number literal>` lines become sliders. */
  isSlider: boolean
  /** Line is a `// note` or blank. */
  isNote: boolean
}

export interface DocResult {
  lines: Map<string, LineResult>
  values: Map<string, Value>
}

const COMPONENTS: Record<string, number> = { x: 0, y: 1, z: 2, w: 3 }

/** Evaluate one AST node in an environment of already-computed names. */
export function evalNode(n: Node, env: Map<string, Value>, ctx: Ctx): Value {
  switch (n.type) {
    case 'num':
      return scalar(n.value)
    case 'name': {
      const v = env.get(n.name)
      if (v) return v
      if (n.name in CONSTANTS) return scalar(CONSTANTS[n.name])
      if (n.name in BUILTINS) throw new EvalError(`'${n.name}' is a function — call it like ${BUILTINS[n.name].sig}`)
      throw new EvalError(`unknown name '${n.name}'`)
    }
    case 'unary': {
      const a = evalNode(n.arg, env, ctx)
      return n.op === '-' ? unaryMinus(a) : a
    }
    case 'binary':
      return binary(n.op, evalNode(n.left, env, ctx), evalNode(n.right, env, ctx))
    case 'call':
      return callBuiltin(
        n.callee,
        n.args.map((a) => evalNode(a, env, ctx)),
        ctx,
      )
    case 'tuple': {
      // (x, y, z) — each component must be a number.
      const c = n.items.map((it, i) => {
        const v = evalNode(it, env, ctx)
        if (v.kind !== 'scalar') throw new EvalError(`vector component ${i + 1} must be a number, got ${typeName(v)}`)
        return v.v
      })
      return vector(c)
    }
    case 'matrix': {
      const rows = n.rows.map((r) =>
        r.map((it) => {
          const v = evalNode(it, env, ctx)
          if (v.kind !== 'scalar') throw new EvalError(`matrix entries must be numbers, got ${typeName(v)}`)
          return v.v
        }),
      )
      const c = rows[0].length
      if (c === 0) throw new EvalError('matrix rows must not be empty')
      rows.forEach((r, i) => {
        if (r.length !== c) throw new EvalError(`matrix row ${i + 1} has ${r.length} entries, row 1 has ${c}`)
      })
      return { kind: 'matrix', m: rows }
    }
    case 'member': {
      const o = evalNode(n.object, env, ctx)
      const idx = COMPONENTS[n.prop]
      if (idx === undefined) throw new EvalError(`unknown component '.${n.prop}' (use .x .y .z .w)`)
      const c = o.kind === 'vector' || o.kind === 'point' ? o.c : o.kind === 'arrow' ? o.v : null
      if (!c) throw new EvalError(`${typeName(o)} has no component .${n.prop}`)
      if (idx >= c.length) throw new EvalError(`.${n.prop} does not exist on ${typeName(o)}`)
      return scalar(c[idx])
    }
  }
}

const isNumberLiteral = (n: Node): boolean =>
  n.type === 'num' || (n.type === 'unary' && n.arg.type === 'num')

export function evaluateDocument(lines: LineInput[], ctx: Ctx): DocResult {
  const results = new Map<string, LineResult>()
  const parsed = new Map<string, { name?: string; expr: Node; deps: Set<string> }>()
  const owner = new Map<string, string>() // name → line id

  // 1) Parse every line and register names.
  for (const line of lines) {
    const r: LineResult = { id: line.id, isSlider: false, isNote: false }
    results.set(line.id, r)
    const text = line.text.trim()
    if (text === '' || text.startsWith('//')) {
      r.isNote = true
      continue
    }
    try {
      const p = parseLine(text)
      r.name = p.name
      if (p.name) {
        if (p.name in BUILTINS) throw new EvalError(`'${p.name}' is a built-in function and can't be redefined`)
        if (owner.has(p.name)) throw new EvalError(`'${p.name}' is already defined above`)
        owner.set(p.name, line.id)
      }
      r.isSlider = !!p.name && isNumberLiteral(p.expr)
      parsed.set(line.id, { ...p, deps: freeNames(p.expr) })
    } catch (e) {
      // Keep the name registered so dependents report "has an error", not "unknown name".
      const m = /^\s*([\p{L}_][\p{L}\p{N}_']*)\s*=/u.exec(text)
      if (m && !owner.has(m[1]) && !(m[1] in BUILTINS)) {
        r.name = m[1]
        owner.set(m[1], line.id)
      }
      r.error = e instanceof ParseError ? `syntax error: ${e.message}` : (e as Error).message
    }
  }

  // 2) Resolve dependencies with a DFS; grey = on the current path (cycle if revisited).
  const values = new Map<string, Value>()
  const state = new Map<string, 'grey' | 'done'>()

  const visit = (id: string, path: string[]): void => {
    const st = state.get(id)
    if (st === 'done') return
    const r = results.get(id)!
    const p = parsed.get(id)
    if (!p) return // line failed to parse; its error is already set
    if (st === 'grey') {
      // Found a cycle: mark every line on it.
      const start = path.indexOf(r.name!)
      const cyc = [...path.slice(start), r.name!]
      const msg = `circular definition: ${cyc.join(' → ')}`
      for (const nm of cyc) {
        const lr = results.get(owner.get(nm)!)!
        lr.error ??= msg
        state.set(lr.id, 'done')
      }
      return
    }
    state.set(id, 'grey')
    const env = new Map<string, Value>()
    const missing: string[] = []
    let depError: string | undefined
    for (const dep of p.deps) {
      const depId = owner.get(dep)
      if (!depId) {
        if (!(dep in CONSTANTS) && !(dep in BUILTINS)) missing.push(dep)
        continue
      }
      if (depId === id) {
        r.error ??= `'${dep}' refers to itself`
        state.set(id, 'done')
        return
      }
      visit(depId, [...path, r.name ?? '?'])
      if (state.get(id) === 'done') return // we were marked as part of a cycle
      const dr = results.get(depId)!
      if (dr.error) depError ??= `depends on '${dep}', which has an error`
      else if (dr.value?.kind === 'none') depError ??= `'${dep}' has no value (${dr.value.reason})`
      else if (dr.value) env.set(dep, dr.value)
    }
    state.set(id, 'done')
    if (missing.length) {
      r.missing = missing
      r.error = missing.length === 1 ? `unknown name '${missing[0]}'` : `unknown names: ${missing.map((m) => `'${m}'`).join(', ')}`
      return
    }
    if (depError) {
      r.error = depError
      return
    }
    try {
      const v = evalNode(p.expr, env, ctx)
      if (numbersOf(v).some((x) => !Number.isFinite(x))) throw new EvalError('result is not a finite number')
      r.value = v
      if (r.name) values.set(r.name, v)
    } catch (e) {
      if (e instanceof EvalError || e instanceof MathError) r.error = e.message
      else r.error = `internal error: ${(e as Error).message}`
    }
  }

  for (const id of parsed.keys()) {
    if (!results.get(id)!.error) visit(id, [])
  }
  return { lines: results, values }
}
