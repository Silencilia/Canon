import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:single` makes one HTML file that opens with a double-click.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  // Relative asset paths, so the same build also works inside a desktop shell.
  base: './',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}))
