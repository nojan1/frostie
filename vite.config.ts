import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // `npm run dev:server` runs the sync API on 8787; the dev server forwards to it.
    proxy: { '/api': { target: 'http://localhost:8787', ws: true } },
  },
})
