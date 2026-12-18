// Entry point of the documentation page (/docs.html). It shares the app's
// stylesheet and theme, but never touches the app's document storage.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import '@fontsource-variable/geist-mono'
import '@/index.css'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DocsApp } from './DocsApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider>
        <DocsApp />
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
)
