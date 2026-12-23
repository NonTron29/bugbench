import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/node_modules\/@codemirror\/(state|view)\//.test(id)) return 'editor-core'
          if (/\/node_modules\/(@codemirror|@lezer|codemirror)\//.test(id)) return 'editor-features'
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': { target: process.env.BUGBENCH_API_TARGET ?? 'http://127.0.0.1:8000' },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    alias: {
      // jsdom needs the browser build. The package's Node export skips layout effects.
      'react-resizable-panels': fileURLToPath(new URL(
        './node_modules/react-resizable-panels/dist/react-resizable-panels.browser.development.js',
        import.meta.url,
      )),
    },
  },
})
