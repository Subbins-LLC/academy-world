import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { LangProvider } from './lib/i18n'
import { SessionProvider } from './lib/session'
import { AcademyProvider } from './lib/academy'
import { CrashBoundary } from './ui/CrashScreen'
import { sessionRemove } from './lib/storage'

// A successful load clears the one-time reload guard for stale code after a deploy.
window.addEventListener('load', () => setTimeout(() => sessionRemove('aw-reloaded'), 10000))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
    <LangProvider>
      <SessionProvider>
        <AcademyProvider>
          <App />
        </AcademyProvider>
      </SessionProvider>
    </LangProvider>
    </CrashBoundary>
  </StrictMode>,
)
