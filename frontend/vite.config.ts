// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  css: {
    postcss: './postcss.config.js',
  },
  server: {
    port: 3232,
    strictPort: true,
    host: true,

    fs: {
      strict: false,           // allows fallback for history API (BrowserRouter)
    },

    proxy: {
      // Proxy /api → backend (your existing rule)
      '/api': {
        target: 'http://localhost:8282',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/api/, '/api'), // keep /api prefix
      },

      // NEW: Proxy /ar → backend (critical for PDF endpoint)
      '/ar': {
        target: 'http://localhost:8282',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path, // keep /ar prefix as-is
      },
    },
  },
  base: '/',   // correct for production too
});