import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { LangProvider } from './lib/i18n'
import { SessionProvider } from './lib/session'
import { AcademyProvider } from './lib/academy'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <SessionProvider>
        <AcademyProvider>
          <App />
        </AcademyProvider>
      </SessionProvider>
    </LangProvider>
  </StrictMode>,
)
