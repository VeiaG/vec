// Better Auth client: same origin, /api/auth (Vite proxies it to the server in development).

import { adminClient, inferAdditionalFields } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient({
  basePath: '/api/auth',
  plugins: [adminClient(), inferAdditionalFields({ user: { graphLimit: { type: 'number', required: false } } })],
})

export const useSession = authClient.useSession

/** Better Auth error → a sentence for a toast. */
export function authMessage(err: { message?: string; code?: string; status?: number } | null | undefined): string {
  if (!err) return 'Something went wrong.'
  if (err.code === 'REGISTRATION_CLOSED' || err.message?.toLowerCase().includes('registration_closed')) return 'New sign-ups are closed right now.'
  return err.message || 'Something went wrong.'
}
