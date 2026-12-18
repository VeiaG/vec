// Server configuration from the environment. Everything has a development default
// except the secret, which production must set.

export interface Config {
  port: number
  /** Where the SQLite file lives (mount a volume here in Docker). */
  dataDir: string
  /** Public URL of the site, e.g. https://vec.veiag.dev (used for auth cookies and redirects). */
  baseUrl: string
  secret: string
  /** Emails that become admins when they sign up (or at startup, if they already exist).
   *  When empty, the first account created becomes the admin. */
  adminEmails: string[]
  github?: { clientId: string; clientSecret: string }
  /** Serve the built SPA from here (production); unset in development, where Vite serves it. */
  distDir?: string
  production: boolean
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production'
  const secret = env.BETTER_AUTH_SECRET ?? ''
  if (production && secret.length < 32) {
    throw new Error('Set BETTER_AUTH_SECRET to a random string of at least 32 characters (e.g. `openssl rand -base64 32`).')
  }
  return {
    port: Number(env.PORT ?? 3000),
    dataDir: env.DATA_DIR ?? './data',
    baseUrl: publicUrl(env.BETTER_AUTH_URL ?? env.BASE_URL ?? 'http://localhost:5199', Number(env.PORT ?? 3000)),
    secret: secret || 'dev-secret-not-for-production-use-0123456789',
    adminEmails: (env.ADMIN_EMAIL ?? env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    github:
      env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
        ? { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET }
        : undefined,
    distDir: env.DIST_DIR ?? (production ? './dist' : undefined),
    production,
  }
}

/**
 * The public URL without a trailing slash. Coolify writes the container port into the URL it
 * generates (https://example.com:3000, where :3000 only tells its proxy where to route). This
 * server never speaks HTTPS on its own port, so an https URL with that port means the default one.
 */
export function publicUrl(raw: string, port: number): string {
  const u = new URL(raw.trim())
  if (u.protocol === 'https:' && u.port === String(port)) u.port = ''
  return u.origin + u.pathname.replace(/\/+$/, '')
}
