// The landing page (/). Its own small bundle: no 3D viewport, no document storage,
// so it loads fast for first-time visitors and search engines.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import '@fontsource-variable/geist-mono'
import '@/index.css'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Landing } from './Landing'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider>
        <Landing />
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
)
