import { Component, type ReactNode } from 'react'

/** Shows the error instead of a blank page, with a way out if the saved document is the cause. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-semibold">Something broke.</p>
        <pre className="max-w-xl text-xs whitespace-pre-wrap text-destructive">{this.state.error.message}</pre>
        <div className="flex gap-2 text-sm">
          <button className="rounded-md border px-3 py-1.5" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <button
            className="rounded-md border px-3 py-1.5"
            onClick={() => {
              localStorage.clear()
              location.hash = ''
              location.reload()
            }}
          >
            Reset document
          </button>
        </div>
      </div>
    )
  }
}
