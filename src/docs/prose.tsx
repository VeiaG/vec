// Small typography building blocks for the docs (no typography plugin needed).

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Section heading with a hover anchor link; `data-toc` lets the scroll-spy find it. */
export function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} data-toc className="group mt-16 scroll-mt-20 border-b pb-2 first:mt-0 text-2xl font-semibold tracking-tight">
      {children}
      <Anchor id={id} />
    </h2>
  )
}

export function H3({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <h3 id={id} data-toc className={cn('group mt-10 scroll-mt-20 text-lg font-semibold tracking-tight', className)}>
      {children}
      <Anchor id={id} />
    </h3>
  )
}

function Anchor({ id }: { id: string }) {
  return (
    <a
      href={`#${id}`}
      aria-label="Link to this section"
      className="ml-2 font-normal text-muted-foreground/0 no-underline transition-colors group-hover:text-muted-foreground/60 hover:text-foreground!"
    >
      #
    </a>
  )
}

export function P({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('mt-4 leading-7 text-foreground/85', className)}>{children}</p>
}

/** Inline code. */
export function C({ children }: { children: ReactNode }) {
  return <code className="rounded-md bg-muted px-1.5 whitespace-nowrap py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>
}

/** A displayed formula. */
export function Formula({ children }: { children: ReactNode }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border-l-2 border-primary/30 bg-muted/50 px-4 py-2 font-mono text-[13px] whitespace-pre text-foreground/90">
      {children}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-sans text-[11px] font-medium text-muted-foreground shadow-[0_1px_0_var(--border)]">
      {children}
    </kbd>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="mt-4 list-disc space-y-1.5 pl-6 leading-7 text-foreground/85 marker:text-muted-foreground/60">{children}</ul>
}

/** A simple bordered table; `rows` cells may be any node. */
export function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-muted-foreground">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-2 align-top leading-6">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A highlighted side note. */
export function Note({ children }: { children: ReactNode }) {
  return <div className="mt-4 rounded-lg border bg-card px-4 py-3 text-sm leading-6 text-muted-foreground">{children}</div>
}

/** Render text with `backtick` spans as inline code. */
export function Rich({ text }: { text: string }) {
  const parts = text.split('`')
  return <>{parts.map((p, i) => (i % 2 ? <C key={i}>{p}</C> : p))}</>
}
