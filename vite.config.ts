/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  // The Hono server (`npm run dev` starts it on :3000) answers /api (auth, cloud graphs),
  // /mcp and the OAuth discovery documents under /.well-known.
  server: {
    // Sign-in expects this origin (BETTER_AUTH_URL defaults to http://localhost:5199).
    port: 5199,
    strictPort: true,
    proxy: Object.fromEntries(['/api', '/mcp', '/.well-known'].map((p) => [p, { target: process.env.VEC_API ?? 'http://localhost:3000' }])),
  },
  test: { include: ['tests/**/*.test.ts'] },
})
