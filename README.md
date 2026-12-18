<p align="center">
  <img src="docs/images/banner.svg" alt="Vec — a sketchpad for vectors and linear algebra" width="100%" />
</p>

<p align="center">
  Write definitions, get a live 2D or 3D picture.<br />
  <a href="https://vec.veiag.dev"><b>vec.veiag.dev</b></a> ·
  <a href="https://vec.veiag.dev/docs">Documentation</a> ·
  <a href="#self-hosting">Self-hosting</a>
</p>

<p align="center">
  <img src="docs/images/editor-3d.jpg" alt="Vec editor with a 3D scene" width="100%" />
</p>

Vec is a Desmos-style playground for vectors, points, planes and matrices. Every line in the sidebar is a
definition. Change one and everything that depends on it updates, in the sidebar and in the viewport.

```text
v = (2, 1, 1)
u = rotZ(t) * (1, 0, 0)          ← t becomes a slider
p = proj(v, u)
arrow(point(p), v - p)
label(point(v), `|v| = ${length(v)}`)
```

## Features

- **A small, forgiving language.** Vectors, points, segments, planes and matrices, with implicit
  multiplication (`2v`, `3pi`). It also has `x`/`y`/`z` components, text and templates, and your own
  functions: `f(a, b) = …`. Errors are plain sentences that point at the problem.
- **2D and 3D.** One viewport that animates between a flat 2D view and an orbiting 3D view, in
  perspective or orthographic projection. A view cube snaps the camera to the faces.
- **Sliders.** Use an undefined name and Vec offers a slider for it, which you can then play.
- **Matrices as transformations.** Show any matrix's basis to see what it does to space. Edit
  matrix literals as a table.
- **Organized graphs.** Groups, drag and drop, colors and visibility. A home screen shows every graph
  saved in this browser (IndexedDB) with a live thumbnail, plus import and export of one graph or all of them.
- **Share links.** The whole graph is compressed into the URL hash, so it never reaches a server.
- **Documentation with live examples** at `/docs`. Every example can be edited in place.

<table>
  <tr>
    <td width="50%"><img src="docs/images/editor-2d.jpg" alt="2D view with a matrix transformation" /></td>
    <td width="50%"><img src="docs/images/home.jpg" alt="Home screen with saved graphs" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Matrices as transformations in 2D</sub></td>
    <td align="center"><sub>All your graphs at a glance</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/images/docs.jpg" alt="Documentation with live examples" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Docs with live, editable examples</sub></td>
  </tr>
</table>

Everything runs in the browser. There are no accounts and nothing is sent anywhere. Accounts, cloud
graphs and an MCP server for AI agents are planned as an optional extra on top.

## Self-hosting

Vec is a static single-page app, so you can host it in either of two ways.

### Docker (recommended)

```sh
git clone https://github.com/VeiaG/vec.git && cd vec
docker build -t vec .
docker run -d -p 3000:3000 --name vec vec
```

This gives you Vec on <http://localhost:3000>. The image builds the app and serves it with a small Node
server. That server caches hashed assets for a year, compresses responses and answers `GET /healthz`.

**Coolify, Dokploy, CapRover and similar:** point a new resource at the repository and pick the
*Dockerfile* build pack. Set the port to **3000** and the health check to `/healthz`.

### Any static host

```sh
npm ci
npm run build      # → dist/
```

Upload `dist/` anywhere that serves files. The host needs one extra setting: any unknown path
(`/g/<id>`, `/docs/…`) must return `index.html`.

<details>
<summary>nginx</summary>

```nginx
server {
  listen 80;
  root /srv/vec/dist;

  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
  location / { try_files $uri /index.html; }
}
```
</details>

<details>
<summary>Caddy</summary>

```caddy
vec.example.com {
  root * /srv/vec/dist
  try_files {path} /index.html
  file_server
  encode zstd gzip
}
```
</details>

<details>
<summary>Netlify / Cloudflare Pages</summary>

Add a `public/_redirects` file before building (it ends up in `dist/`) containing:

```text
/*  /index.html  200
```
</details>

## Development

Requires Node 24+.

```sh
npm install
npm run dev        # Vite dev server
npm test           # vitest: math, language, docs examples
npm run build      # type-check + production build
npm start          # serve dist/ with the production server (port 3000)
```

| Path             | What lives there                                                          |
| ---------------- | ------------------------------------------------------------------------- |
| `src/lang`       | Tokenizer, Pratt parser, evaluator (dependencies, cycles, user functions) |
| `src/math`       | Pure vector, matrix and plane math                                        |
| `src/view`       | three.js viewport: cameras, 2D⇄3D transition, view cube, labels, picking  |
| `src/state`      | zustand store, groups, IndexedDB persistence, share links, router         |
| `src/components` | Sidebar, rows, matrix editor, menus (shadcn/ui on Base UI)                |
| `src/docs`       | Documentation pages and live examples                                     |
| `server`         | Hono server for production (static files today; API later)                |

Stack: React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, three.js, zustand, Hono.

## License

[MIT](LICENSE)
