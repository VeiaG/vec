import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { openDb } from '../server/db.ts'

type App = Awaited<ReturnType<typeof createApp>>['app']
let app: App
const cfg = { ...loadConfig({ NODE_ENV: 'test' }), adminEmails: ['admin@vec.test'], distDir: undefined }
const ORIGIN = cfg.baseUrl
const graph = (n = 1) => ({ l: Array.from({ length: n }, (_, i) => ({ t: `v${i} = (${i}, 1)`, c: '#e5484d' })), a: 'deg' })

beforeEach(async () => {
  ;({ app } = await createApp(openDb(':memory:'), cfg))
})

async function signUp(email: string): Promise<string> {
  const res = await app.request('/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email, password: 'correct-horse-battery', name: email.split('@')[0] }),
  })
  if (res.status !== 200) throw new Error(`sign-up ${res.status}: ${await res.text()}`)
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
}

function call(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('cloud graphs API', () => {
  it('public config; graphs need a session', async () => {
    expect(await (await call(null, 'GET', '/config')).json()).toEqual({ registrationOpen: true, github: false })
    expect((await call(null, 'GET', '/graphs')).status).toBe(401)
  })

  it('create, list, update, delete', async () => {
    const me = await signUp('ann@vec.test')
    const created = await (await call(me, 'POST', '/graphs', { name: ' Plane ', data: graph(3) })).json()
    expect(created).toMatchObject({ name: 'Plane', lines: 3, version: 1 })
    expect(created.id).toMatch(/^c[a-z0-9]+$/)
    const upd = await (await call(me, 'PUT', `/graphs/${created.id}`, { data: graph(4) })).json()
    expect(upd.version).toBe(2)
    const list = await (await call(me, 'GET', '/graphs')).json()
    expect(list).toHaveLength(1)
    expect(list[0].lines).toBe(4)
    expect((await call(me, 'DELETE', `/graphs/${created.id}`)).status).toBe(200)
    expect((await call(me, 'GET', `/graphs/${created.id}`)).status).toBe(404)
  })

  it('graphs are private to their owner', async () => {
    const ann = await signUp('ann@vec.test')
    const bob = await signUp('bob@vec.test')
    const g = await (await call(ann, 'POST', '/graphs', { name: 'A', data: graph() })).json()
    expect((await call(bob, 'GET', `/graphs/${g.id}`)).status).toBe(404)
    expect((await call(bob, 'PUT', `/graphs/${g.id}`, { name: 'x' })).status).toBe(404)
  })

  it('per-user limit (default 5), raised by an admin; admins unlimited', async () => {
    const ann = await signUp('ann@vec.test')
    const admin = await signUp('admin@vec.test')
    for (let i = 0; i < 5; i++) expect((await call(ann, 'POST', '/graphs', { name: `g${i}`, data: graph() })).status).toBe(201)
    const sixth = await call(ann, 'POST', '/graphs', { name: 'g6', data: graph() })
    expect(sixth.status).toBe(403)
    expect((await sixth.json()).error).toBe('graph_limit')

    const users = (await (await call(admin, 'GET', '/admin/users')).json()) as { id: string; email: string; graphs: number }[]
    const annRow = users.find((u) => u.email === 'ann@vec.test')!
    expect(annRow.graphs).toBe(5)
    expect((await call(admin, 'PATCH', `/admin/users/${annRow.id}`, { graphLimit: 6 })).status).toBe(200)
    expect((await call(ann, 'POST', '/graphs', { name: 'g6', data: graph() })).status).toBe(201)

    for (let i = 0; i < 8; i++) expect((await call(admin, 'POST', '/graphs', { name: `a${i}`, data: graph() })).status).toBe(201)
    expect((await (await call(admin, 'GET', '/me')).json()).graphLimit).toBeNull()
  })

  it('admin routes are admin-only', async () => {
    const ann = await signUp('ann@vec.test')
    expect((await call(ann, 'GET', '/admin/users')).status).toBe(403)
    expect((await call(ann, 'PUT', '/admin/settings', { defaultGraphLimit: 100 })).status).toBe(403)
  })

  it('the server-wide cap applies to regular users only', async () => {
    const admin = await signUp('admin@vec.test')
    const ann = await signUp('ann@vec.test')
    const bob = await signUp('bob@vec.test')
    await call(admin, 'PUT', '/admin/settings', { globalGraphCap: 1 })
    expect((await call(ann, 'POST', '/graphs', { name: 'a', data: graph() })).status).toBe(201)
    const full = await call(bob, 'POST', '/graphs', { name: 'b', data: graph() })
    expect(full.status).toBe(507)
    expect((await full.json()).message).toMatch(/server can’t take more/)
    expect((await (await call(bob, 'GET', '/me')).json()).serverFull).toBeTruthy()
    expect((await call(admin, 'POST', '/graphs', { name: 'mine', data: graph() })).status).toBe(201)
  })

  it('per-graph size and line caps', async () => {
    const admin = await signUp('admin@vec.test')
    const ann = await signUp('ann@vec.test')
    await call(admin, 'PUT', '/admin/settings', { maxLines: 3 })
    const big = await call(ann, 'POST', '/graphs', { name: 'big', data: graph(4) })
    expect(big.status).toBe(413)
    expect((await call(ann, 'POST', '/graphs', { name: 'bad', data: { nope: 1 } })).status).toBe(400)
    expect((await call(admin, 'POST', '/graphs', { name: 'big', data: graph(50) })).status).toBe(201)
  })

  it('writes are rate-limited per user', async () => {
    const admin = await signUp('admin@vec.test')
    const ann = await signUp('ann@vec.test')
    await call(admin, 'PUT', '/admin/settings', { writesPerMinute: 3 })
    const g = await (await call(ann, 'POST', '/graphs', { name: 'g', data: graph() })).json()
    expect((await call(ann, 'PUT', `/graphs/${g.id}`, { name: '1' })).status).toBe(200)
    expect((await call(ann, 'PUT', `/graphs/${g.id}`, { name: '2' })).status).toBe(200)
    expect((await call(ann, 'PUT', `/graphs/${g.id}`, { name: '3' })).status).toBe(429)
  })

  it('closed registration; bad settings rejected', async () => {
    const admin = await signUp('admin@vec.test')
    expect((await call(admin, 'PUT', '/admin/settings', { defaultGraphLimit: -1 })).status).toBe(400)
    expect((await call(admin, 'PUT', '/admin/settings', { registrationOpen: false })).status).toBe(200)
    expect((await (await call(null, 'GET', '/config')).json()).registrationOpen).toBe(false)
    await expect(signUp('late@vec.test')).rejects.toThrow(/sign-up 4\d\d/)
  })

  it('an admin can’t drop their own admin role', async () => {
    const admin = await signUp('admin@vec.test')
    const users = (await (await call(admin, 'GET', '/admin/users')).json()) as { id: string }[]
    expect((await call(admin, 'PATCH', `/admin/users/${users[0].id}`, { role: 'user' })).status).toBe(400)
  })

  it('an admin can set someone’s password', async () => {
    const admin = await signUp('admin@vec.test')
    await signUp('ann@vec.test')
    const users = (await (await call(admin, 'GET', '/admin/users')).json()) as { id: string; email: string }[]
    const ann = users.find((u) => u.email === 'ann@vec.test')!
    const set = await app.request('/api/auth/admin/set-user-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: admin },
      body: JSON.stringify({ userId: ann.id, newPassword: 'a-brand-new-password' }),
    })
    expect(set.status).toBe(200)
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email: 'ann@vec.test', password: 'a-brand-new-password' }),
    })
    expect(signIn.status).toBe(200)
  })
})

describe('without ADMIN_EMAIL', () => {
  it('the first account becomes the admin, later ones don’t', async () => {
    ;({ app } = await createApp(openDb(':memory:'), { ...cfg, adminEmails: [] }))
    const first = await signUp('first@vec.test')
    const second = await signUp('second@vec.test')
    expect((await (await call(first, 'GET', '/me')).json()).admin).toBe(true)
    expect((await (await call(second, 'GET', '/me')).json()).admin).toBe(false)
  })
})
