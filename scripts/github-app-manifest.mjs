// One-time helper: creates the Receipts GitHub App through GitHub's
// App Manifest flow, so every setting is pre-filled and correct.
// Run `node scripts/github-app-manifest.mjs`, press the green button,
// and the credentials land in .env (git-ignored) and Netlify env vars.
import http from 'node:http';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const PORT = 8899;
const PROD = process.env.PROD_URL ?? 'https://receipts-year.netlify.app';
const manifest = {
  name: 'Receipts (Year in review)',
  url: PROD,
  description: 'Your year at work, written up with proof. Read-only.',
  public: true,
  hook_attributes: { url: `${PROD}/hooks/none`, active: false },
  redirect_url: `http://localhost:${PORT}/done`,
  callback_urls: [`${PROD}/auth/callback`, 'http://localhost:8888/auth/callback'],
  request_oauth_on_install: true,
  default_permissions: {
    metadata: 'read',
    contents: 'read',
    pull_requests: 'read',
    issues: 'read',
    emails: 'read', // the manifest's name for the "Email addresses" account permission
  },
  default_events: [],
};

const page = `<!doctype html><meta charset="utf-8"><title>Create the Receipts GitHub App</title>
<body style="font:16px system-ui;max-width:560px;margin:15vh auto;line-height:1.5">
<h1 style="font-weight:600">Create the Receipts GitHub App</h1>
<p>Everything is pre-filled: read-only access, no webhook, installable on any account.</p>
<form action="https://github.com/settings/apps/new" method="post">
<input type="hidden" name="manifest" value='${JSON.stringify(manifest).replace(/'/g, '&#39;')}'>
<button style="font:inherit;padding:10px 18px;background:#1f883d;color:#fff;border:0;border-radius:6px;cursor:pointer">Continue to GitHub →</button>
</form></body>`;

function setEnv(lines) {
  const existing = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
  const keep = existing
    .split('\n')
    .filter((l) => l && !Object.keys(lines).some((k) => l.startsWith(k + '=')));
  fs.writeFileSync(
    '.env',
    [...keep, ...Object.entries(lines).map(([k, v]) => `${k}=${v}`)].join('\n') + '\n',
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' }).end(page);
    return;
  }
  if (url.pathname === '/done') {
    const code = url.searchParams.get('code');
    const r = await fetch(`https://api.github.com/app-manifests/${code}/conversions`, {
      method: 'POST',
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'receipts-setup' },
    });
    if (!r.ok) {
      res.writeHead(500).end(`GitHub said ${r.status}: ${await r.text()}`);
      return;
    }
    const app = await r.json();
    const vals = {
      GITHUB_APP_ID: String(app.id),
      GITHUB_APP_SLUG: app.slug,
      GITHUB_CLIENT_ID: app.client_id,
      GITHUB_CLIENT_SECRET: app.client_secret,
    };
    setEnv(vals);
    fs.writeFileSync('.github-app.pem.local', app.pem);
    for (const [k, v] of Object.entries(vals)) {
      try {
        execFileSync('netlify', ['env:set', k, v, ...(k === 'GITHUB_CLIENT_SECRET' ? ['--secret'] : [])], {
          stdio: 'inherit',
          shell: process.platform === 'win32',
        });
      } catch (e) {
        console.error('env:set failed for', k, e.message);
      }
    }
    res
      .writeHead(200, { 'content-type': 'text/html' })
      .end(
        `<body style="font:16px system-ui;max-width:560px;margin:15vh auto"><h1>Done ✓</h1><p>The app <b>${app.slug}</b> exists and its keys are saved. You can close this tab.</p></body>`,
      );
    console.log('GITHUB_APP_CREATED', app.slug, app.html_url);
    setTimeout(() => process.exit(0), 500);
  }
});
server.listen(PORT, () => console.log(`Open http://localhost:${PORT}`));
