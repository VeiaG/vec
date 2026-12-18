// Lets the server import the app's pure TypeScript modules (src/lang, src/math) as they are:
// resolves the `@/` alias and extensionless relative imports the way Vite does.
// Registered before anything else is imported (see index.ts).

import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))

registerHooks({
  resolve(specifier, context, next) {
    let target: string | null = null
    if (specifier.startsWith('@/')) target = SRC + specifier.slice(2)
    else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith(pathToFileURL(SRC).href)) {
      target = fileURLToPath(new URL(specifier, context.parentURL))
    }
    if (target && !/\.[cm]?[jt]sx?$/.test(target)) {
      const found = [`${target}.ts`, `${target}/index.ts`].find((f) => existsSync(f))
      if (found) return next(pathToFileURL(found).href, context)
    } else if (target) return next(pathToFileURL(target).href, context)
    return next(specifier, context)
  },
})
