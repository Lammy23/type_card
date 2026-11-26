// Every face a font theme can ask for ships here, in the app. A face is only read from disk once something is set in it.
import '@fontsource/bebas-neue/latin-400.css'
import '@fontsource/bebas-neue/latin-ext-400.css'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import '@fontsource-variable/literata/index.css'
import '@fontsource-variable/montserrat/index.css'
import '@fontsource-variable/space-grotesk/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/shell/App.tsx'
import { actLikeADesktopApp } from './app/shell/desktop.ts'
import './lammy-kit/theme.css'
import './app/styles.css'
import './app/frame.css'
import { showSettingsOnPage } from './settings.ts'
import { showZoom } from './app/shell/zoom.ts'

// Both before the first screen is drawn: the theme, so the app never shows in
// another one for a moment, and the platform, so the window's bar is laid out
// for it from the start.
showSettingsOnPage()
showZoom()
actLikeADesktopApp()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
