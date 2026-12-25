import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/**
 * Tells the browser where a built page may send anything: only to its own database.
 * Even a script that got into the page could not carry a world or a session elsewhere.
 */
const onlyTalksTo = (supabase = ''): Plugin => ({
  name: 'canon-csp',
  apply: 'build',
  transformIndexHtml: () => {
    const images = "'self' data: blob:"
    const policy = [`connect-src ${images} ${supabase}`, `img-src ${images}`, `font-src 'self' data:`, `object-src 'none'`, `frame-src 'none'`, `base-uri 'none'`, `form-action 'none'`]
    return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy.join('; ') }, injectTo: 'head-prepend' }]
  },
})

// `npm run build:single` makes one HTML file that opens with a double-click.
export default defineConfig(({ mode }) => ({
  plugins: [react(), onlyTalksTo(loadEnv(mode, process.cwd()).VITE_SUPABASE_URL), ...(mode === 'single' ? [viteSingleFile()] : [])],
  // Relative asset paths, so the same build also works inside a desktop shell.
  base: './',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}))
