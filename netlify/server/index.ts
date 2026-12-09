// Netlify Server entry: the Receipts API as a fetch-style app. Static files
// (the React app) are served by Netlify's CDN; the server only claims the
// API and the GitHub sign-in routes.
import type { Config } from '@netlify/server';
import { createApp } from '../../server/app.ts';

export const config: Config = {
  path: ['/api/*', '/auth/*'],
  size: 'small',
  // One instance keeps sync jobs, rate limits and caches coherent.
  scale: { max: 1 },
  // The app shell, for the SPA fallback in server/app.ts.
  includedFiles: ['../../dist/index.html'],
};

const app = createApp();

export default app.fetch;
