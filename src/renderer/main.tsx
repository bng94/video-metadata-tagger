import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ErrorScreen from '@components/ErrorScreen'
import './styles.css'
import { applyTheme, initialTheme } from '@utils/theme'

// Set the theme before the first paint so the window doesn't flash.
applyTheme(initialTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
  </StrictMode>,
)
