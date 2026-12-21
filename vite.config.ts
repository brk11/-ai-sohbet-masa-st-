import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

const r = (p: string) => path.resolve(__dirname, p)

export default defineConfig({
  root: r('src/renderer'),
  base: './',
  plugins: [react()],
  resolve: {
    alias: { '@shared': r('src/shared') },
  },
  build: {
    outDir: r('dist/renderer'),
    emptyOutDir: true,
    target: 'chrome120',
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
  },
})
