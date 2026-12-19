// The MCP endpoint end to end: discovery, dynamic client registration, PKCE authorization
// with sign-in and consent, the token, then tool calls that edit a cloud graph.

import { createHash, randomBytes } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { openDb } from '../server/db.ts'
import { onGraphChange } from '../server/graphs.ts'

type App = Awaited<ReturnType<typeof createApp>>['app']
let app: App
// A named admin, so the test user (the first account) stays a regular user with limits.
const cfg = { ...loadConfig({ NODE_ENV: 'test' }), baseUrl: 'http://localhost:4000', distDir: undefined, adminEmails: ['owner@vec.test'] }
const BASE = cfg.baseUrl
const REDIRECT = 'http://127.0.0.1:33418/callback'

const req = (path: string, init: RequestInit = {}) => app.request(new URL(path, BASE).href, init)
let cookie = ''
let token = ''

beforeAll(async () => {
  ;({ app } = await createApp(openDb(':memory:'), cfg))
})

async function rpc(method: string, params: object = {}, auth = token) {
  const res = await req('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${auth}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  return { status: res.status, body: (await res.json()) as { result?: any; error?: any } }
}
const call = async (name: string, args: object = {}) =>
  (await rpc('tools/call', { name, arguments: args })).body.result as { content: { text: string }[]; isError?: boolean }

describe('MCP with OAuth', () => {
  it('asks for a token and says where to get one', async () => {
    const res = await req('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain(`${BASE}/.well-known/oauth-protected-resource/mcp`)
    const prm = await (await req('/.well-known/oauth-protected-resource/mcp')).json()
    expect(prm).toMatchObject({ resource: `${BASE}/mcp`, authorization_servers: [`${BASE}/api/auth`] })
    const as = await (await req('/.well-known/oauth-authorization-server/api/auth')).json()
    expect(as.registration_endpoint).toBe(`${BASE}/api/auth/oauth2/register`)
    expect(as.code_challenge_methods_supported).toContain('S256')
  })

  it('registers a client, signs in, consents and gets a token', async () => {
    const reg = await req('/api/auth/oauth2/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test client',
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      }),
    })
    if (reg.status >= 300) throw new Error(await reg.text())
    const client = (await reg.json()) as { client_id: string }

    const signUp = await req('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE },
      body: JSON.stringify({ email: 'agent-user@vec.test', password: 'correct-horse-battery', name: 'Ada' }),
    })
    expect(signUp.status).toBe(200)
    cookie = signUp.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ')

    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const auth = new URL('/api/auth/oauth2/authorize', BASE)
    for (const [k, v] of Object.entries({
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      scope: 'openid profile email offline_access',
      resource: `${BASE}/mcp`,
      state: 'xyz',
    }))
      auth.searchParams.set(k, v)
    const authorize = await req(auth.pathname + auth.search, { headers: { cookie }, redirect: 'manual' })
    expect(authorize.status).toBe(302)
    const consentUrl = new URL(authorize.headers.get('location')!, BASE)
    expect(consentUrl.pathname).toBe('/consent')

    const consent = await req('/api/auth/oauth2/consent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: BASE },
      body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
    })
    expect(consent.status).toBe(200)
    const back = new URL(((await consent.json()) as { url: string }).url)
    expect(back.origin + back.pathname).toBe(REDIRECT)
    expect(back.searchParams.get('state')).toBe('xyz')

    const tok = await req('/api/auth/oauth2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: back.searchParams.get('code')!,
        redirect_uri: REDIRECT,
        client_id: client.client_id,
        code_verifier: verifier,
        resource: `${BASE}/mcp`,
      }),
    })
    expect(tok.status).toBe(200)
    const t = (await tok.json()) as { access_token: string; refresh_token?: string }
    token = t.access_token
    expect(token.split('.')).toHaveLength(3)
    expect(t.refresh_token).toBeTruthy()
  })

  it('lists and runs the tools', async () => {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    expect(init.status).toBe(200)
    expect(init.body.result.serverInfo.name).toBe('vec')
    expect(init.body.result.instructions).toMatch(/get_language_reference/)

    const tools = (await rpc('tools/list')).body.result.tools.map((t: { name: string }) => t.name)
    expect(tools).toEqual(
      expect.arrayContaining(['list_graphs', 'get_graph', 'create_graph', 'add_lines', 'update_lines', 'replace_lines', 'delete_lines', 'evaluate']),
    )

    expect((await call('get_language_reference')).content[0].text).toMatch(/cross\(a, b\)/)

    const created = (await call('create_graph', { name: 'Agent graph', lines: ['v = (1, 2)', 'w = 2v'] })).content[0].text
    const id = /id (c[a-z0-9]+)/.exec(created)![1]
    expect(created).toContain('= (2, 4)')
    expect(created).toContain(`${BASE}/g/${id}`)

    // Edits announce themselves (that's how an open editor follows along).
    const events: number[] = []
    const off = onGraphChange(id, (e) => events.push(e.version))
    const added = (await call('add_lines', { graph_id: id, lines: ['u = q * w', 'a = (1, 1)'], group: 'Helpers' })).content[0].text
    // New lines get unused colors, except that a group's lines share one.
    expect(new Set(added.match(/#[0-9a-f]{6}/g)).size).toBe(3)
    expect(added).toContain('[group] Helpers')
    expect(added).toMatch(/unknown name 'q'|undefined: q/)
    await call('add_lines', { graph_id: id, lines: ['q = 3'], after_line: 0 })
    off()
    expect(events).toEqual([2, 3])

    const g = (await call('get_graph', { graph_id: id })).content[0].text
    expect(g).toMatch(/1 {2}q = 3/)
    if (/✗/.test(g)) throw new Error(g)

    const upd = (
      await call('update_lines', {
        graph_id: id,
        changes: [
          { line: 2, text: 'v = (3, 4)', color: '#123456' },
          { line: 3, color: '#654321', hidden: true },
        ],
      })
    ).content[0].text
    expect(upd).toContain('#123456')
    expect(upd).toMatch(/#654321, hidden/)
    const del = (await call('delete_lines', { graph_id: id, lines: [4] })).content[0].text // the group header
    expect(del).not.toContain('[group]')
    expect((await call('update_lines', { graph_id: id, changes: [{ line: 99, text: 'x' }] })).isError).toBe(true)

    expect((await call('evaluate', { lines: ['cross((1,0,0), (0,1,0))'] })).content[0].text).toContain('(0, 0, 1)')
    expect((await call('list_graphs')).content[0].text).toContain('Agent graph')
  })

  it('builds a scene with groups and colors in one call, and answers briefly for big graphs', async () => {
    const created = (await call('create_graph', { name: 'Scene', lines: ['p = (0, 0, 0)'], coordinates: 'y-up-left' })).content[0].text
    expect(created).toMatch(/Y up, left-handed/)
    const id = /id (c[a-z0-9]+)/.exec(created)![1]
    const many = Array.from({ length: 40 }, (_, i) => `k${i} = ${i}`)
    const out = (
      await call('replace_lines', {
        graph_id: id,
        lines: [
          'p = (0, 0, 0)',
          { group: 'Camera', color: '#3e63dd', lines: ['eye = (0, 1, -5)', { text: 'look = (0, 0, 1)', color: '#e5484d' }] },
          { group: 'Triangle', lines: ['a = (1, 0, 0)', 'b = (0, 1, 0)', 'segment(a, b)'] },
          ...many,
        ],
      })
    ).content[0].text
    expect(out).toMatch(/\[group\] Camera/)
    expect(out).toMatch(/eye = \(0, 1, -5\)[\s\S]*#3e63dd/)
    expect(out).toMatch(/look = \(0, 0, 1\)[\s\S]*#e5484d/)
    // The triangle's lines share one color: the first one's.
    const tri = /\[group\] Triangle([\s\S]*?)k0 =/.exec(out)![1]
    expect(new Set(tri.match(/#[0-9a-f]{6}/g)).size).toBe(1)

    // A small edit to a big graph lists just what changed.
    const small = (await call('add_lines', { graph_id: id, lines: ['c = (0, 0, 1)'], group: 'Triangle' })).content[0].text
    expect(small).toMatch(/Changed lines/)
    expect(small).not.toContain('k10 =')
    expect(small).toContain(tri.match(/#[0-9a-f]{6}/)![0]) // took the group's color

    // Moving a line into another group.
    const now = (await call('get_graph', { graph_id: id })).content[0].text as string
    const n = now
      .split('\n')
      .find((l) => /^\s*\d+\s+k3 =/.test(l))!
      .trim()
      .split(/\s+/)[0]
    const moved = (await call('update_lines', { graph_id: id, changes: [{ line: Number(n), group: 'Camera' }] })).content[0].text
    expect(moved).toMatch(/5 +k3 = 3[\s\S]*group “Camera”/)

    // Group descriptions: set with the group, changed on the header, refused on other lines.
    const described = (
      await call('add_lines', { graph_id: id, lines: ['m = 1'], group: 'Camera', group_description: 'Eye and view direction' })
    ).content[0].text
    expect(described).toMatch(/\[group\] Camera\n +description: Eye and view direction/)
    const header = (await call('get_graph', { graph_id: id })).content[0].text.match(/(\d+) +\[group\] Triangle/)![1]
    const changed = (await call('update_lines', { graph_id: id, changes: [{ line: Number(header), description: 'Three corners' }] })).content[0].text
    expect(changed).toMatch(/\[group\] Triangle\n +description: Three corners/)
    const cleared = (await call('update_lines', { graph_id: id, changes: [{ line: Number(header), description: '' }] })).content[0].text
    expect(cleared).not.toContain('Three corners')
    const notGroup = await call('update_lines', { graph_id: id, changes: [{ line: 1, description: 'x' }] })
    expect(notGroup.isError).toBe(true)
    expect(notGroup.content[0].text).toMatch(/isn't a group header/)
    const replaced = (
      await call('replace_lines', { graph_id: id, lines: [{ group: 'Axes', description: 'The three unit vectors', lines: ['i = (1, 0, 0)'] }] })
    ).content[0].text
    expect(replaced).toMatch(/\[group\] Axes\n +description: The three unit vectors/)
    const setting = (await call('update_graph_settings', { graph_id: id, coordinates: 'z-up' })).content[0].text
    expect(setting).toMatch(/Z up/)
    // Unknown arguments are an error, not silently dropped.
    const typo = await call('update_graph_settings', { graph_id: id, axes: 'y-up' })
    expect(typo.isError).toBe(true)
    expect(typo.content[0].text).toMatch(/axes/)
    const nested = await call('add_lines', { graph_id: id, lines: [{ text: 'q = 1', colour: '#ff0000' }] })
    expect(nested.isError).toBe(true)
    expect(nested.content[0].text).toMatch(/colour/)
  })

  it('applies the user’s limits and rejects other tokens', async () => {
    for (let i = 0; i < 3; i++) await call('create_graph', { name: `g${i}` })
    const sixth = await call('create_graph', { name: 'one too many' })
    expect(sixth.isError).toBe(true)
    expect(sixth.content[0].text).toMatch(/cloud graphs/)
    expect((await rpc('tools/list', {}, 'not-a-token')).status).toBe(401)
    // A browser session cookie is not an MCP token.
    const res = await req('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: '{}' })
    expect(res.status).toBe(401)
  })

  it('stops working once the user disconnects the app', async () => {
    const list = (await (await req('/api/connections', { headers: { cookie } })).json()) as { clientId: string; name: string }[]
    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('Test client')
    expect((await rpc('tools/list')).status).toBe(200)
    expect((await req(`/api/connections/${list[0].clientId}`, { method: 'DELETE', headers: { cookie, origin: BASE } })).status).toBe(200)
    expect((await rpc('tools/list')).status).toBe(401)
  })
})
