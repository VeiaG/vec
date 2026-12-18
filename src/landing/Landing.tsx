import { useMemo } from 'react'
import { useTheme } from 'next-themes'
import { ArrowRight, Axis3d, BookOpen, Bot, Grid3x3, Moon, PencilLine, SlidersHorizontal, Sun } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { GitHubLink, GitHubMark, REPO_URL } from '@/components/GitHubLink'
import { GraphThumb } from '@/components/GraphThumb'
import { LiveExample } from '@/docs/LiveExample'
import type { Example as SheetExample } from '@/docs/examples'
import { EXAMPLES } from '@/state/examples'
import { ScrollGrid } from './ScrollGrid'
import { makeLines, type Doc } from '@/state/store'
import { cn } from '@/lib/utils'

const APP = '/app'

const HERO: SheetExample = {
  lines: ['t = 35', 'v = (2, 1.5, 2.2)', 'u = rotZ(t) * (3.2, 0, 0)', 'p = project(v, u)', 'arrow(point(p), v - p)'],
}

const FEATURES: { icon: React.ReactNode; title: string; text: string; code?: string }[] = [
  {
    icon: <PencilLine />,
    title: 'Write it like your notes',
    text: 'Name things and reuse them, in any order. No buttons to find, no nodes to wire: one line, one object.',
    code: 'n = cross(v, u)',
  },
  {
    icon: <Axis3d />,
    title: '2D or 3D, by itself',
    text: 'Flat things stay in a clean 2D grid; the first 3D vector turns the view into a 3D scene you can orbit.',
    code: 'w = (1, 2, 3)',
  },
  {
    icon: <Grid3x3 />,
    title: 'Matrices you can see',
    text: 'Show where a matrix sends the basis vectors, apply it to anything, compose rotations, scales and shears.',
    code: 'R = rotZ(30) * scale(2, 1, 1)',
  },
  {
    icon: <SlidersHorizontal />,
    title: 'Sliders and motion',
    text: 'A name with a number becomes a slider. Drag it or press play and watch everything that depends on it move.',
    code: 't = 30',
  },
  {
    icon: <BookOpen />,
    title: 'Your book’s axes',
    text: 'Z up like in math, Y up like OpenGL, or left-handed like Unity, DirectX and many graphics books.',
  },
  {
    icon: <Bot />,
    title: 'Let Claude draw it',
    text: 'Connect an AI assistant over MCP and ask it to build a scene. It edits your graph while you watch it change.',
  },
]

/** Someone who has used the app in this browser before goes straight to their graphs. */
const returning = () => {
  try {
    return !!localStorage.getItem('vector-playground:current')
  } catch {
    return false
  }
}

export function Landing() {
  const back = useMemo(() => returning(), [])
  return (
    <div className="relative min-h-dvh bg-background text-foreground">
      <ScrollGrid />
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          <a href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-5" />
            Vec
          </a>
          <span className="ml-auto" />
          <a href="/docs" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Docs
          </a>
          <GitHubLink />
          <ThemeButton />
          <a href={APP} className={cn(buttonVariants({ size: 'sm' }), 'ml-1')}>
            {back ? 'Your graphs' : 'Open Vec'} <ArrowRight />
          </a>
        </div>
      </header>

      <main className="relative z-10">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-14 pb-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-20">
          <div>
            <p className="text-sm text-muted-foreground">Free · open source · nothing to install</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Write the math.
              <br />
              See it in 3D.
            </h1>
            <p className="mt-5 max-w-md text-lg leading-8 text-pretty text-muted-foreground">
              Vec is a sketchpad for vectors and linear algebra. Type vectors, planes and matrices the way you write them in your notes, and the picture follows
              as you type.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <a href={APP} className={cn(buttonVariants({ size: 'lg' }), 'px-4')}>
                Open the playground <ArrowRight />
              </a>
              <a href="/docs" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'px-4')}>
                How it works
              </a>
            </div>
          </div>
          <div>
            <LiveExample example={HERO} className="shadow-lg" previewClassName="sm:w-[52%] min-h-[300px]" />
            <p className="mt-2.5 text-center text-xs text-muted-foreground">This is live: change a line or the slider, drag the picture to turn it.</p>
          </div>
        </section>

        <section className="border-y bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 className="text-2xl font-semibold tracking-tight">Small on purpose</h2>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              No panels full of tools and no node editor. A list of lines on the left, a picture on the right, and a language that reads like the board in
              class.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <div key={f.title} className="rounded-xl border bg-card p-5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-muted text-foreground [&_svg]:size-4">{f.icon}</div>
                  <h3 className="mt-4 font-medium">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{f.text}</p>
                  {f.code ? <code className="mt-3 inline-block rounded-md bg-muted px-2 py-1 font-mono text-xs">{f.code}</code> : null}
                </div>
              ))}
            </div>
          </div>
        </section>

        <Examples />

        <section className="mx-auto max-w-6xl px-4 pb-20">
          <div className="flex flex-col items-start gap-5 rounded-2xl border bg-card p-8 sm:flex-row sm:items-center">
            <div className="flex-1">
              <h2 className="text-xl font-semibold tracking-tight">Start with an empty page</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                No account needed: graphs stay in your browser. Sign in when you want them in the cloud, on every device.
              </p>
            </div>
            <a href={APP} className={cn(buttonVariants({ size: 'lg' }), 'px-4')}>
              Open Vec <ArrowRight />
            </a>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
          <span className="flex items-center gap-2 font-medium text-foreground">
            <img src="/favicon.svg" alt="" className="size-4" /> Vec
          </span>
          <a href="/docs" className="hover:text-foreground">
            Documentation
          </a>
          <a href="/docs/reference" className="hover:text-foreground">
            Function reference
          </a>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 hover:text-foreground">
            <GitHubMark /> Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  )
}

/** The app's examples as pictures; a click opens a copy in the playground. */
function Examples() {
  const docs = useMemo(() => EXAMPLES.map((ex): Doc => ({ lines: makeLines(ex.lines), angle: 'deg', view: 'auto', projection: 'persp', coords: 'z-up' })), [])
  const open = async (doc: Doc) => {
    const { encodeDoc } = await import('@/state/persist')
    location.href = `/app#s=${await encodeDoc(doc)}`
  }
  return (
    <section className="mx-auto max-w-6xl px-4 py-16">
      <h2 className="text-2xl font-semibold tracking-tight">Things to try</h2>
      <p className="mt-2 text-muted-foreground">Each opens as your own copy, ready to change.</p>
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {EXAMPLES.map((ex, i) => (
          <button
            key={ex.title}
            type="button"
            onClick={() => void open(docs[i])}
            className="group overflow-hidden rounded-lg border bg-card text-left transition hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <div className="aspect-[4/3] border-b bg-muted/30">
              <GraphThumb doc={docs[i]} className="min-h-0" />
            </div>
            <div className="truncate px-2.5 py-2 text-xs font-medium">{ex.title}</div>
          </button>
        ))}
      </div>
    </section>
  )
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  return (
    <Button variant="ghost" size="icon-sm" aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
