import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import '@fontsource-variable/geist-mono'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadInitial, startAutosave } from '@/state/persist'

// Open a graph (shared link → last open → most recent → new) before the first render.
loadInitial().then(() => {
  startAutosave()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <TooltipProvider>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
          <Toaster position="bottom-center" />
        </TooltipProvider>
      </ThemeProvider>
    </StrictMode>,
  )
})
