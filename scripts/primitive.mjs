// Renders submission/primitive.png (1600×1000): how Receipts uses Netlify Database.
//   node scripts/primitive.mjs
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Embedded, so the page needs no file access.
const font = (f) =>
  `data:font/woff2;base64,${readFileSync(path.resolve('public/fonts', f)).toString('base64')}`;
const tables = [
  ['events', 'PRs, reviews, issues, commit weeks'],
  ['classifications', 'Built · Fixed · Helped · Learned'],
  ['repos', 'name, language, private?'],
  ['receipts', 'draft + verification report'],
  ['sync_runs', 'resumable cursor'],
  ['github_tokens', 'AES-256-GCM'],
  ['daily_checkins', 'Today’s Receipt'],
  ['usage_ledger', 'credits the caps read'],
  ['users', 'every row cascades from here'],
];

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Newsreader; src: url('${font('newsreader.woff2')}'); font-weight: 200 800; }
@font-face { font-family: Newsreader; font-style: italic; src: url('${font('newsreader-italic.woff2')}'); font-weight: 200 800; }
@font-face { font-family: 'Plex Sans'; src: url('${font('plex-sans.woff2')}'); font-weight: 100 700; }
@font-face { font-family: 'Plex Mono'; src: url('${font('plex-mono-500.woff2')}'); font-weight: 500; }
* { box-sizing: border-box; margin: 0; }
body { width: 1600px; height: 1000px; background: #fbf8f1; color: #1b1a17; font-family: 'Plex Sans'; padding: 64px 80px; position: relative; overflow: hidden; }
.eyebrow { font-family: 'Plex Mono'; font-weight: 500; font-size: 18px; letter-spacing: .12em; text-transform: uppercase; color: #6b675e; }
h1 { font-family: Newsreader; font-weight: 400; font-size: 52px; line-height: 1.05; margin-top: 14px; }
h1 em { color: #2f7d5b; }
.card { position: absolute; background: #fffdf8; border: 1.5px solid #1b1a17; border-radius: 6px; padding: 18px 22px; }
.card h3 { font-family: Newsreader; font-weight: 500; font-size: 28px; }
.card p { font-size: 17px; color: #3a3833; margin-top: 6px; line-height: 1.4; }
.tag { font-family: 'Plex Mono'; font-weight: 500; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; color: #6b675e; }
.db { left: 560px; top: 250px; width: 480px; padding: 22px 26px; border-width: 2.5px; box-shadow: 8px 8px 0 #1b1a17; }
.db h3 { font-size: 36px; }
.db table { width: 100%; border-collapse: collapse; margin-top: 12px; }
.db td { padding: 6.5px 0; border-top: 1px dashed #cfc8b8; font-size: 16px; color: #3a3833; }
.db td:first-child { font-family: 'Plex Mono'; font-weight: 500; color: #1b1a17; width: 46%; }
.off { border-style: dashed; color: #6b675e; background: transparent; }
.off h3 { color: #6b675e; }
.stamp { display: inline-block; margin-top: 10px; padding: 3px 12px; border: 2px solid #c8432b; color: #c8432b; font-family: 'Plex Mono'; font-weight: 500; font-size: 14px; letter-spacing: .1em; transform: rotate(-3deg); }
.ok { color: #2f7d5b; }
.cut { color: #c8432b; }
.mono { font-family: 'Plex Mono'; font-weight: 500; font-size: 15px; }
svg { position: absolute; inset: 0; }
.foot { position: absolute; left: 80px; right: 80px; bottom: 44px; display: flex; justify-content: space-between; font-size: 17px; color: #6b675e; border-top: 1px solid #d8d1c1; padding-top: 16px; }
.foot b { font-family: Newsreader; font-weight: 500; font-size: 22px; color: #1b1a17; }
</style></head><body>
<div class="eyebrow">Receipts · Primitive: Netlify Database</div>
<h1>Every line is checked against <em>Netlify Database.</em></h1>

<svg width="1600" height="1000" viewBox="0 0 1600 1000">
  <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0 10 5 0 10z" fill="#1b1a17"/></marker>
  <marker id="g" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0 10 5 0 10z" fill="#9b968b"/></marker></defs>
  <path d="M410 340 H552" stroke="#1b1a17" stroke-width="2.5" fill="none" marker-end="url(#a)"/>
  <path d="M410 560 H552" stroke="#1b1a17" stroke-width="2.5" fill="none" marker-end="url(#a)"/>
  <path d="M1048 330 H1182" stroke="#1b1a17" stroke-width="2.5" fill="none" marker-end="url(#a)"/>
  <path d="M1182 540 H1048" stroke="#1b1a17" stroke-width="2.5" fill="none" marker-end="url(#a)"/>
  <path d="M1350 420 V468" stroke="#1b1a17" stroke-width="2.5" fill="none" marker-end="url(#a)"/>
  <path d="M1350 640 V700" stroke="#1b1a17" stroke-width="2.5" fill="none" marker-end="url(#a)"/>
</svg>

<div class="card" style="left:80px; top:270px; width:330px">
  <div class="tag">1 · Import</div>
  <h3>GitHub, read-only</h3>
  <p>12 months of pull requests, reviews, issues and commits. Resumable sync on Netlify Server.</p>
</div>
<div class="card" style="left:80px; top:490px; width:330px">
  <div class="tag">You</div>
  <h3>Edits &amp; check-ins</h3>
  <p>Today’s Receipt, edited lines, delete everything in one transaction.</p>
</div>

<div class="card db">
  <div class="tag">Postgres · Drizzle migrations</div>
  <h3>Netlify Database</h3>
  <table>${tables.map(([t, d]) => `<tr><td>${t}</td><td>${d}</td></tr>`).join('')}</table>
</div>

<div class="card" style="left:1190px; top:250px; width:330px">
  <div class="tag">2 · Evidence pack</div>
  <h3>Facts with ids</h3>
  <p class="mono">f-reviews = 61<br>h3 → a merged pull request</p>
</div>
<div class="card" style="left:1190px; top:476px; width:330px">
  <div class="tag">3 · Verifier</div>
  <h3>Every sentence</h3>
  <p><span class="ok">✓</span> ids exist and are yours<br><span class="ok">✓</span> numbers, repos, dates, people match<br><span class="cut">✕</span> “I reviewed 90…” is cut</p>
</div>
<div class="card" style="left:1190px; top:708px; width:330px">
  <div class="tag">4 · Out</div>
  <h3>Your Year Receipt</h3>
  <p>A receipt on every line, plus the verification report.</p>
</div>

<div class="card" style="left:1190px; top:150px; width:330px; padding:12px 18px">
  <p style="margin:0"><b>Writer:</b> plain writer, from the evidence only.</p>
</div>
<div class="card off" style="left:560px; top:760px; width:480px; padding:14px 22px">
  <div class="tag">Designed &amp; wired in</div>
  <p style="margin-top:4px">AI drafting via Netlify AI Gateway sits behind the same verifier.</p>
  <span class="stamp">SWITCHED OFF</span>
</div>

<div class="foot"><span><b>Receipts.</b> Your year, with proof.</span><span>receipts-year.netlify.app</span></div>
</body></html>`;

mkdirSync('submission', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'submission/primitive.png' });
await browser.close();
console.log('wrote submission/primitive.png');
