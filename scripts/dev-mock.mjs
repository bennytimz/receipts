// Runs the whole app locally against Mock GitHub, at no cost:
// a fresh PGlite database, the fixture AI, and the mock on :8890.
//   npm run dev:mock            (keeps the local data in .dev-data/mock)
//   npm run dev:mock -- --fresh (starts from an empty database)
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve('.dev-data/mock');
if (process.argv.includes('--fresh')) rmSync(dir, { recursive: true, force: true });

const env = {
  ...process.env,
  GITHUB_API_URL: 'http://localhost:8890',
  GITHUB_WEB_URL: 'http://localhost:8890',
  GITHUB_CLIENT_ID: 'mock-client',
  GITHUB_CLIENT_SECRET: 'mock-secret',
  GITHUB_APP_SLUG: 'receipts-mock',
  PGLITE_DIR: dir,
  DB_DRIVER: 'pglite',
  AI_MODE: 'fixture',
  APP_ORIGIN: 'http://localhost:8888',
};
const run = (cmd, args) => spawn(cmd, args, { env, stdio: 'inherit', shell: process.platform === 'win32' });
const children = [
  run('npx', ['tsx', 'scripts/mock-github.ts']),
  run('npx', ['netlify', 'dev', '--port', '8888']),
];
const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children) c.on('exit', stop);
