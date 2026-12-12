// frontend/vite.config.ts
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), '');
  const businessTimezone =
    environment.APP_TIMEZONE?.trim() ||
    environment.CASHIER_TIMEZONE?.trim() ||
    environment.VITE_APP_TIMEZONE?.trim() ||
    'Africa/Bujumbura';

  return {
    define: {
      'import.meta.env.VITE_APP_TIMEZONE': JSON.stringify(businessTimezone),
    },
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
          target: 'http://10.10.50.130:8282',
          changeOrigin: true,
        },
      },
    },
    base: '/',
  };
});