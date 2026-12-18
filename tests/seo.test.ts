import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { openDb } from '../server/db.ts'

const BASE = 'https://vec.example'
let app: Awaited<ReturnType<typeof createApp>>['app']

beforeAll(async () => {
  const dist = mkdtempSync(join(tmpdir(), 'vec-dist-'))
  writeFileSync(join(dist, 'index.html'), '<html><head>\n<!-- seo -->\n<title>Vec</title>\n<!-- /seo -->\n</head><body></body></html>')
  ;({ app } = await createApp(openDb(':memory:'), { ...loadConfig({ NODE_ENV: 'test' }), baseUrl: BASE, distDir: dist }))
})

const page = async (path: string) => (await app.request(path)).text()

describe('search engines and link previews', () => {
  it('gives each page its own title, description and canonical URL', async () => {
    const home = await page('/')
    expect(home).toMatch(/<title>Vec — Vectors and linear algebra/)
    expect(home).toContain(`<link rel="canonical" href="${BASE}/" />`)
    expect(home).toContain(`<meta property="og:image" content="${BASE}/og.jpg" />`)

    const ref = await page('/docs/reference')
    expect(ref).toContain('<title>Function reference — Vec docs</title>')
    expect(ref).toMatch(/name="description" content="Every built-in function/)
    expect(ref).toContain(`href="${BASE}/docs/reference"`)
    // The first page lives at /docs.
    expect(await page('/docs/getting-started')).toContain(`href="${BASE}/docs"`)
  })

  it('keeps private pages out of the index', async () => {
    for (const p of ['/g/c123', '/login', '/account', '/admin']) {
      const html = await page(p)
      expect(html).toContain('<meta name="robots" content="noindex" />')
      expect(html).not.toContain('rel="canonical"')
    }
  })

  it('serves robots.txt and a sitemap', async () => {
    expect(await page('/robots.txt')).toContain(`Sitemap: ${BASE}/sitemap.xml`)
    const map = await page('/sitemap.xml')
    expect(map).toContain(`<loc>${BASE}/docs/reference</loc>`)
    expect(map).not.toContain('/docs/getting-started')
    expect((await app.request('/missing.js')).status).toBe(404)
  })
})
