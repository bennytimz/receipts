import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

// The SPA renders its own 404, so Netlify's 404.html is the app shell.
const notFoundPage = () => ({
  name: 'receipts-404',
  closeBundle() {
    if (fs.existsSync('dist/index.html')) fs.copyFileSync('dist/index.html', 'dist/404.html');
  },
});

export default defineConfig({
  plugins: [react(), notFoundPage()],
  // Preact's compat layer stands in for React: the same API at a sixth of the size.
  resolve: {
    alias: [
      { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
      { find: /^react-dom$/, replacement: 'preact/compat' },
      { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react\/jsx-dev-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react$/, replacement: 'preact/compat' },
    ],
  },
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/preact')) return 'preact';
          if (
            id.includes('@tanstack/react-router') ||
            id.includes('@tanstack/router-core') ||
            id.includes('@tanstack/history')
          )
            return 'router';
          if (id.includes('@tanstack/')) return 'query';
          if (id.includes('node_modules/zod')) return 'zod';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8888', '/auth': 'http://localhost:8888' },
  },
});
