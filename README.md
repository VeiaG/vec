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
- **AI assistants over MCP.** Connect Claude (claude.ai or Claude Code) or any MCP client to
  `/mcp`. It reads every line with its value or error, edits your cloud graphs, and you watch the
  picture change live. Sign-in is standard OAuth with dynamic client registration.
- **Optional accounts and cloud graphs.** Sign in to keep a few graphs on the server and open them
  anywhere. Move any graph between the browser and the cloud, or export everything to JSON. An admin
  panel sets per-user limits, server-wide caps and whether sign-ups are open.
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

Everything runs in the browser, and an account is optional: graphs kept in the browser are unlimited
and never sent anywhere.

### Connect an AI assistant

| Client      | How                                                                                  |
| ----------- | ------------------------------------------------------------------------------------ |
| claude.ai   | Settings → Connectors → *Add custom connector*, URL `https://vec.veiag.dev/mcp`      |
| Claude Code | `claude mcp add --transport http vec https://vec.veiag.dev/mcp`, then `/mcp`         |

The first time, Vec asks you to sign in and allow the app. Tools: `list_graphs`, `get_graph`,
`create_graph`, `add_lines`, `update_lines`, `delete_lines`, `replace_lines`, `update_graph_settings`,
`evaluate` and `get_language_reference`. An assistant only sees cloud graphs, and can't delete graphs.

## Self-hosting

Vec is a single-page app with a small Node server for accounts and cloud graphs (SQLite, no external
database). Host it with Docker for everything, or as plain static files without accounts.

### Docker (recommended)

```sh
git clone https://github.com/VeiaG/vec.git && cd vec
docker build -t vec .
docker run -d -p 3000:3000 -v vec-data:/app/data \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e BETTER_AUTH_URL=http://localhost:3000 \
  --name vec vec
```

This gives you Vec on <http://localhost:3000>. The first account you create is the admin (or, if you
set `ADMIN_EMAIL`, the accounts with those addresses). The admin panel is in the account menu; it can
also set a new password for someone who forgot theirs. The server keeps everything in one SQLite file in
`/app/data`, so mount a volume there. It also caches hashed assets for a year, compresses responses and
answers `GET /healthz`.

| Variable               | Required | Meaning                                                                  |
| ---------------------- | -------- | ------------------------------------------------------------------------ |
| `BETTER_AUTH_SECRET`   | yes      | Random string, 32+ characters. Signs sessions; keep it stable.           |
| `BETTER_AUTH_URL`      | yes      | The public URL, e.g. `https://vec.example.com`                           |
| `ADMIN_EMAIL`          |          | Comma-separated admin emails. Unset: the first account is the admin      |
| `GITHUB_CLIENT_ID`     |          | Adds “Continue with GitHub”; callback `<URL>/api/auth/callback/github`   |
| `GITHUB_CLIENT_SECRET` |          |                                                                          |
| `PORT`, `DATA_DIR`     |          | Defaults `3000` and `/app/data`                                          |

The MCP endpoint is `<BETTER_AUTH_URL>/mcp`. claude.ai can only reach it over public HTTPS.

**Coolify:** create a resource from the repository with the *Docker Compose* build pack. It uses
[`docker-compose.yml`](docker-compose.yml), which has Coolify generate the secret, take the URL from the
domain you set for the `vec` service, and keep the database in a volume. Set the domain, deploy, sign up.

**Dokploy, CapRover and similar:** use the *Dockerfile* build pack, port **3000**, health check
`/healthz`, the variables above and a persistent volume at `/app/data`.

**Limits.** Browser graphs have no limits. Cloud graphs default to 5 per user, at most 1000 lines and
256 KB each, and 120 saves a minute. On top of that there is a server-wide cap of 2000 graphs and
200 MB for regular users. When it's reached, people get a friendly “server is full” message and keep
working in the browser. Admins have no limits and don't count toward the caps. Change any of these in
the admin panel, and raise or lower the limit for one person.

### Any static host

```sh
npm ci
npm run build      # → dist/
```

Upload `dist/` anywhere that serves files. Everything except accounts and cloud graphs works this
way. The host needs one extra setting: any unknown path (`/g/<id>`, `/docs/…`) must return
`index.html`.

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
npm run dev        # Vite (:5173) + API server (:3000, data in ./data), /api proxied
npm test           # vitest: math, language, docs examples, API and limits
npm run build      # type-check + production build
npm start          # serve dist/ with the production server (port 3000)
```

In development, settings come from the environment (see `.env.example`). Without them, a dev secret
is used and the database goes to `./data/vec.db`.

| Path             | What lives there                                                          |
| ---------------- | ------------------------------------------------------------------------- |
| `src/lang`       | Tokenizer, Pratt parser, evaluator (dependencies, cycles, user functions) |
| `src/math`       | Pure vector, matrix and plane math                                        |
| `src/view`       | three.js viewport: cameras, 2D⇄3D transition, view cube, labels, picking  |
| `src/state`      | zustand store, groups, IndexedDB persistence, share links, router         |
| `src/components` | Sidebar, rows, matrix editor, menus (shadcn/ui on Base UI)                |
| `src/docs`       | Documentation pages and live examples                                     |
| `server`         | Hono server: Better Auth, cloud graphs API, limits, admin, static files   |
| `server/mcp`     | MCP server: tools, graph model for agents, language reference             |

Stack: React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, three.js, zustand, Hono, Better Auth,
SQLite (`node:sqlite`).

## License

[MIT](LICENSE)
