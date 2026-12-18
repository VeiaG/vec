# Vector Playground

Desmos-style playground for vectors and linear algebra: definitions in the sidebar, live 2D/3D view.

```
npm install
npm run dev     # http://localhost:5173
npm test        # vitest: math + parser/evaluator
npm run build
```

- `src/math` — pure vector/matrix/plane math (tested)
- `src/lang` — tokenizer, Pratt parser, evaluator with dependency resolution and cycle detection
- `src/view` — three.js scene: one renderer, perspective camera for 3D, orthographic for 2D,
  animated dolly-zoom transition between them
- `src/state` — zustand store, localStorage + URL hash persistence, examples
