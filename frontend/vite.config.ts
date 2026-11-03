// frontend/vite.config.ts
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
      // Single clean proxy point - everything under /api goes to backend
      '/api': {
        target: 'https://alchemdemo.tejgroup.in/api/v1/',
        changeOrigin: true,
        secure: false,
        // Do NOT rewrite — we want to keep /api/v1/... as-is
      },
    },
  },
  base: '/',
});