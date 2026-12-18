// Accounts: Better Auth with email + password (and GitHub if configured), roles from its
// admin plugin. Sign-ups can be closed by an admin. Admins: ADMIN_EMAIL users, or else the first user.
// It is also the OAuth 2.1 authorization server for the MCP endpoint (/mcp): AI clients such as
// claude.ai or Claude Code register themselves (dynamic client registration), the user signs in
// and approves on /consent, and the client gets an access token bound to /mcp.

import type { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { mcp } from '@better-auth/mcp'
import { admin, jwt } from 'better-auth/plugins'
import type { Config } from './config.ts'
import { getSettings } from './settings.ts'

/** The MCP endpoint's URL: the audience of every access token. */
export const mcpResource = (cfg: Config) => `${cfg.baseUrl}/mcp`

export function createAuth(db: DatabaseSync, cfg: Config) {
  const options = {
    database: db,
    baseURL: cfg.baseUrl,
    basePath: '/api/auth',
    secret: cfg.secret,
    trustedOrigins: cfg.production
      ? [cfg.baseUrl]
      : [cfg.baseUrl, 'http://localhost:5199', 'http://localhost:5200', 'http://localhost:5173', 'http://localhost:3000'],
    emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
    socialProviders: cfg.github ? { github: { clientId: cfg.github.clientId, clientSecret: cfg.github.clientSecret } } : {},
    user: {
      deleteUser: { enabled: true },
      additionalFields: {
        /** Cloud graphs this user may keep; null = the default from settings. Set by admins only. */
        graphLimit: { type: 'number', required: false, input: false },
      },
      validateUserInfo: ({ source }: { source: { action: string; method: string } }) => {
        if (source.action === 'create-user' && source.method !== 'admin' && !getSettings(db).registrationOpen) {
          return { error: 'registration_closed', errorDescription: 'New sign-ups are closed right now.' }
        }
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Admins: the ADMIN_EMAIL addresses; without ADMIN_EMAIL, whoever signs up first.
          before: async (user: { email: string } & Record<string, unknown>) => {
            const first = !cfg.adminEmails.length && !db.prepare('SELECT 1 FROM "user" LIMIT 1').get()
            return first || cfg.adminEmails.includes(user.email.toLowerCase()) ? { data: { ...user, role: 'admin' } } : undefined
          },
        },
      },
    },
    plugins: [
      admin(),
      // Signs the OAuth access tokens; the /token endpoint (session → JWT) isn't needed.
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: '/login',
        consentPage: '/consent',
        resource: mcpResource(cfg),
        scopes: ['openid', 'profile', 'email', 'offline_access'],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // Claude Code and other local tools redirect to http://localhost:<port>: register those as
        // native apps; https redirects (claude.ai) stay web apps.
        clientRegistrationDefaultApplicationType: 'infer',
        clientRegistrationDefaultScopes: ['openid', 'profile', 'email', 'offline_access'],
      }),
    ],
    disabledPaths: ['/token'],
    advanced: { useSecureCookies: cfg.baseUrl.startsWith('https://') },
  } satisfies Parameters<typeof betterAuth>[0]

  const auth = betterAuth(options)

  /** Create / update Better Auth's tables, then promote ADMIN_EMAIL users that already exist. */
  async function migrate() {
    const { runMigrations } = await getMigrations(options)
    await runMigrations()
    if (cfg.adminEmails.length) {
      const set = db.prepare(`UPDATE "user" SET role = 'admin' WHERE lower(email) = ?`)
      for (const e of cfg.adminEmails) set.run(e)
    }
  }

  return { auth, migrate }
}

export type Auth = ReturnType<typeof createAuth>['auth']
