import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Firebase Hosting (pembukuan-digital-urban.web.app) — situs di root, hasil build di dist/
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage'],
          charts: ['recharts'],
          icons: ['lucide-react'],
        },
      },
    },
  },
})
