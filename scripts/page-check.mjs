import { chromium } from '@playwright/test';
const out = process.argv[2];
const b = await chromium.launch();
const pages = [
  '/',
  '/sample',
  '/sample/receipt',
  '/sample/today',
  '/engineering',
  '/why',
  '/connect',
  '/nope',
];
for (const [w, h, tag] of [
  [1440, 900, 'd'],
  [390, 844, 'm'],
]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message.slice(0, 200)));
  let bytes = 0;
  p.on('response', async (r) => {
    try {
      bytes += (await r.body()).length;
    } catch {}
  });
  for (const path of pages) {
    errs.length = 0;
    bytes = 0;
    await p.goto('http://localhost:8888' + path, { waitUntil: 'networkidle' });
    await p.waitForTimeout(600);
    const h1 = await p
      .locator('h1')
      .first()
      .textContent()
      .catch(() => '(no h1)');
    await p.screenshot({
      path: `${out}/${tag}${path.replace(/\//g, '_') || '_root'}.png`,
      fullPage: tag === 'd' && path === '/',
    });
    console.log(
      tag,
      path,
      '|',
      (h1 ?? '').trim().slice(0, 60),
      '|',
      Math.round(bytes / 1024) + 'KB',
      errs.length ? '\n   ERR ' + errs.join('\n   ERR ') : '',
    );
  }
  await ctx.close();
}
await b.close();
