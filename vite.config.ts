import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

// The SPA renders its own 404, so Netlify's 404.html is the app shell.
// The sample gets its own copy too, so link previews show Sam's card.
const notFoundPage = () => ({
  name: 'receipts-404',
  closeBundle() {
    if (!fs.existsSync('dist/index.html')) return;
    const html = fs.readFileSync('dist/index.html', 'utf8');
    fs.writeFileSync('dist/404.html', html);
    fs.mkdirSync('dist/sample', { recursive: true });
    fs.writeFileSync(
      'dist/sample/index.html',
      html
        .replace('/og/landing.png', '/og/sample.png')
        .replace(
          'content="https://receipts-year.netlify.app/"',
          'content="https://receipts-year.netlify.app/sample"',
        )
        .replace(
          'content="Receipts — your year, with proof"',
          'content="Sam Okafor’s 2026, with receipts · a sample year"',
        ),
    );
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
