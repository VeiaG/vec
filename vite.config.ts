/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  // /api (auth, cloud graphs) is the Hono server: `npm run dev` starts it on :3000.
  server: { proxy: { '/api': { target: process.env.VEC_API ?? 'http://localhost:3000', changeOrigin: false } } },
  test: { include: ['tests/**/*.test.ts'] },
})
