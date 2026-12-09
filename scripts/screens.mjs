// Screenshots of every screen against `npm run dev:mock` (fresh), for design review.
//   node scripts/screens.mjs <outDir>
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'screens';
mkdirSync(out, { recursive: true });
const base = 'http://localhost:8888';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const page = await ctx.newPage();
const shot = async (name, opts = {}) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${name}.png`, ...opts });
  console.log('shot', name);
};

await page.goto(`${base}/auth/login`);
await page.getByRole('button', { name: 'Authorize' }).click();
await page.waitForURL(/\/app\/sync/);
await page.waitForTimeout(1500);
await shot('live-sync-progress');
await page.getByRole('heading', { name: /All gathered/ }).waitFor({ timeout: 60_000 });
await shot('live-sync-done');
await page.goto(`${base}/app`);
await page.getByText('reviews given').waitFor();
await shot('live-year', { fullPage: true });
await page.goto(`${base}/app/receipt`);
await shot('live-receipt-empty');
await page.getByRole('button', { name: 'Write my Year Receipt' }).click();
await page.getByRole('heading', { name: 'Verification report' }).waitFor({ timeout: 30_000 });
await shot('live-receipt', { fullPage: true });
await page
  .getByRole('button', { name: /show the proof/ })
  .nth(2)
  .click();
await shot('live-receipt-proof');
await page.keyboard.press('Escape');
await page.emulateMedia({ media: 'print' });
await shot('live-receipt-print', { fullPage: true });
await page.emulateMedia({ media: 'screen' });
await page.pdf({ path: `${out}/receipt.pdf`, format: 'A4', printBackground: true });
await page.keyboard.press('Control+k');
await shot('command-menu');
await page.keyboard.press('Escape');
await page.goto(`${base}/app/today`);
await shot('live-today');
await page.goto(`${base}/app/privacy`);
await shot('live-privacy', { fullPage: true });

await page.emulateMedia({ colorScheme: 'dark' });
await page.evaluate(() => localStorage.setItem('rcpt-theme', 'dark'));
for (const [name, path] of [
  ['dark-landing', '/'],
  ['dark-receipt', '/sample/receipt'],
  ['dark-year', '/sample'],
]) {
  await page.goto(`${base}${path}`);
  await shot(name);
}
await page.evaluate(() => localStorage.removeItem('rcpt-theme'));
await page.emulateMedia({ colorScheme: 'light' });

await page.setViewportSize({ width: 390, height: 844 });
for (const [name, path] of [
  ['m-landing', '/'],
  ['m-live-year', '/app'],
  ['m-privacy', '/app/privacy'],
  ['m-why', '/why'],
  ['m-engineering', '/engineering'],
]) {
  await page.goto(`${base}${path}`);
  await shot(name, { fullPage: name === 'm-landing' });
}
await browser.close();
