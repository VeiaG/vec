// What search engines and link previews see: per-page <head> tags in index.html,
// robots.txt and sitemap.xml. The app itself renders in the browser.

import { PAGES } from '../src/docs/toc.ts'

const SITE = 'Vec'
const TAGLINE = 'Vectors and linear algebra, live in 2D and 3D'
const DESCRIPTION =
  'Write vectors, points, planes and matrices like in your notes and see them instantly in an interactive 2D or 3D picture. ' +
  'A free online vector calculator and linear algebra visualizer: cross products, projections, matrix transformations.'

/** One sentence per docs page, for search results. */
const DOCS: Record<string, string> = {
  'getting-started': 'How Vec works: write a line, see it drawn. Vectors, points, sliders and groups in a few minutes.',
  syntax: 'The Vec language: numbers, vectors, matrices, operators, implicit multiplication, names and comments.',
  types: 'Values in Vec and how they are drawn: vectors, points, arrows, planes, lines, segments, matrices and labels.',
  functions: 'Define your own functions in Vec and use them like built-ins.',
  angles: 'Degrees or radians: how Vec handles angles in trigonometry, rotations and angle().',
  reference: 'Every built-in function with examples: dot, cross, length, normalize, project, angle, planes, intersections, rotation, scale, shear and more.',
  viewport: 'Use the 2D and 3D view: orbit, zoom, perspective and orthographic, the view cube, coordinate systems and right-click menus.',
  cloud: 'Save graphs to your account and let an AI assistant such as Claude build and edit them over MCP.',
  keyboard: 'Keyboard shortcuts for the Vec editor.',
}

/** Pages that should not appear in search results. */
const PRIVATE = /^\/(app|g|login|account|admin|consent)(\/|$)/

interface Meta {
  title: string
  description: string
  path: string
  index: boolean
}

export function metaFor(path: string): Meta {
  const clean = path.replace(/\/+$/, '') || '/'
  if (clean === '/docs' || clean.startsWith('/docs/')) {
    const id = clean.slice('/docs/'.length)
    const page = PAGES.find((p) => p.id === id)
    // The first page lives at /docs itself.
    if (page && page.id !== PAGES[0].id) return { title: `${page.title} — ${SITE} docs`, description: DOCS[page.id] ?? DESCRIPTION, path: clean, index: true }
    return { title: `${SITE} documentation — ${TAGLINE}`, description: DOCS[PAGES[0].id], path: '/docs', index: clean === '/docs' || !!page }
  }
  return { title: `${SITE} — ${TAGLINE}`, description: DESCRIPTION, path: clean, index: !PRIVATE.test(clean) && clean === '/' }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** The tags between <!-- seo --> and <!-- /seo --> in index.html. */
export function headTags(m: Meta, baseUrl: string): string {
  const url = baseUrl + (m.path === '/' ? '/' : m.path)
  const image = `${baseUrl}/og.jpg`
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    m.index ? `<link rel="canonical" href="${esc(url)}" />` : '<meta name="robots" content="noindex" />',
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join('\n    ')
}

/** index.html with the page's tags in place of the defaults. */
export function withHead(html: string, path: string, baseUrl: string): string {
  return html.replace(/<!-- seo -->[\s\S]*?<!-- \/seo -->/, `<!-- seo -->\n    ${headTags(metaFor(path), baseUrl)}\n    <!-- /seo -->`)
}

export const robots = (baseUrl: string) =>
  ['User-agent: *', 'Disallow: /api/', 'Disallow: /g/', 'Disallow: /account', 'Disallow: /admin', '', `Sitemap: ${baseUrl}/sitemap.xml`, ''].join('\n')

export function sitemap(baseUrl: string): string {
  const urls = ['/', '/docs', ...PAGES.filter((p) => p.id !== PAGES[0].id).map((p) => `/docs/${p.id}`)]
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${baseUrl}${u === '/' ? '/' : u}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n')
}
