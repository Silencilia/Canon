import '@fontsource-variable/hanken-grotesk/wght.css'
import '@fontsource/spectral/latin-300.css'
import '@fontsource/spectral/latin-300-italic.css'
import '@fontsource/spectral/latin-400.css'
import '@fontsource/spectral/latin-ext-300.css'
import '@fontsource/spectral/latin-ext-400.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { localRepository, type Repository } from './data/repository'
import { CodexStore } from './data/store'
import { App } from './ui/App'
import './ui/styles.css'

const root = createRoot(document.getElementById('root')!)

async function open(repository: Repository) {
  try {
    const store = new CodexStore(repository, await repository.load())
    root.render(
      <StrictMode>
        <App store={store} />
      </StrictMode>,
    )
  } catch (error) {
    root.render(<p className="error">Canon could not read its saved data: {error instanceof Error ? error.message : String(error)}</p>)
  }
}

// With a Supabase project set up, worlds live there behind a sign-in. Without one they stay in this browser.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (url && key) {
  void import('./ui/SignIn').then(({ signInFirst }) => signInFirst(root, url, key, open))
} else {
  void open(localRepository())
}
