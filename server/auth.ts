// Accounts: Better Auth with email + password (and GitHub if configured), roles from its
// admin plugin. Sign-ups can be closed by an admin; ADMIN_EMAIL users become admins.

import type { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { admin } from 'better-auth/plugins'
import type { Config } from './config.ts'
import { getSettings } from './settings.ts'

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
          before: async (user: { email: string } & Record<string, unknown>) =>
            cfg.adminEmails.includes(user.email.toLowerCase()) ? { data: { ...user, role: 'admin' } } : undefined,
        },
      },
    },
    plugins: [admin()],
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
