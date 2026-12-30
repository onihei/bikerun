import { defineConfig } from 'vite'

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  // 絵と音は media/ に置き、名前に符号を付けて assets/ へ出す (src/lib/media.ts)
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
  server: {
    proxy: {
      '/api': 'http://localhost:10500',
    },
  },
})
