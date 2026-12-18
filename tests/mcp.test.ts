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
const call = async (name: string, args: object = {}) => (await rpc('tools/call', { name, arguments: args })).body.result as { content: { text: string }[]; isError?: boolean }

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
    cookie = signUp.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')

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
    expect(tools).toEqual(expect.arrayContaining(['list_graphs', 'get_graph', 'create_graph', 'add_lines', 'update_line', 'delete_lines', 'evaluate']))

    expect((await call('get_language_reference')).content[0].text).toMatch(/cross\(a, b\)/)

    const created = (await call('create_graph', { name: 'Agent graph', lines: ['v = (1, 2)', 'w = 2v'] })).content[0].text
    const id = /id (c[a-z0-9]+)/.exec(created)![1]
    expect(created).toContain('= (2, 4)')
    expect(created).toContain(`${BASE}/g/${id}`)

    // Edits announce themselves (that's how an open editor follows along).
    const events: number[] = []
    const off = onGraphChange(id, (e) => events.push(e.version))
    const added = (await call('add_lines', { graph_id: id, lines: ['u = q * w', 'a = (1, 1)'], group: 'Helpers' })).content[0].text
    // Each new line gets its own color, like in the editor.
    expect(new Set(added.match(/#[0-9a-f]{6}/g)).size).toBe(4)
    expect(added).toContain('[group] Helpers')
    expect(added).toMatch(/unknown name 'q'|undefined: q/)
    await call('add_lines', { graph_id: id, lines: ['q = 3'], after_line: 0 })
    off()
    expect(events).toEqual([2, 3])

    const g = (await call('get_graph', { graph_id: id })).content[0].text
    expect(g).toMatch(/1 {2}q = 3/)
    if (/✗/.test(g)) throw new Error(g)

    const upd = (await call('update_line', { graph_id: id, line: 2, text: 'v = (3, 4)', color: '#123456' })).content[0].text
    expect(upd).toContain('#123456')
    const del = (await call('delete_lines', { graph_id: id, lines: [4] })).content[0].text // the group header
    expect(del).not.toContain('[group]')
    expect((await call('update_line', { graph_id: id, line: 99, text: 'x' })).isError).toBe(true)

    expect((await call('evaluate', { lines: ['cross((1,0,0), (0,1,0))'] })).content[0].text).toContain('(0, 0, 1)')
    expect((await call('list_graphs')).content[0].text).toContain('Agent graph')
  })

  it('applies the user’s limits and rejects other tokens', async () => {
    for (let i = 0; i < 4; i++) await call('create_graph', { name: `g${i}` })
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
