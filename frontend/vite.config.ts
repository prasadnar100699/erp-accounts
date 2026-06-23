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
    fs: { strict: false },

    proxy: {
      // Proxy everything starting with /api to backend
      '/api': {
        target: 'http://10.10.50.130:8282',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/api/, '/api'), // keep /api prefix
      },

      // NEW: Proxy /ar → backend (critical for PDF endpoint)
      '/ar': {
        target: 'http://10.10.50.130:8282',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path, // keep /ar prefix as-is
      },
    },
  },
  base: '/',   // correct for production too
});