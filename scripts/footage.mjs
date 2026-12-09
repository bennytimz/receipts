// Screen footage for the videos, against `AI_ENABLED=false npm run dev:mock -- --fresh`
// (the same state as production: the plain writer, checked by the verifier).
//   node scripts/footage.mjs [outDir]
// Writes one .webm per clip and marks.json (seconds into each clip), so the
// edit can skip the mock sign-in page and start on the moments that matter.
import { chromium } from '@playwright/test';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = process.argv[2] ?? 'video/footage';
mkdirSync(out, { recursive: true });
const base = 'http://localhost:8888';
const size = { width: 1920, height: 1080 };
const browser = await chromium.launch();
const marks = {};

async function clip(name, fn) {
  const ctx = await browser.newContext({ viewport: size, recordVideo: { dir: out, size } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  marks[name] = {};
  const mark = (k) => (marks[name][k] = +((Date.now() - t0) / 1000).toFixed(2));
  await fn(page, mark);
  mark('end');
  await ctx.close();
  renameSync(await page.video().path(), path.join(out, `${name}.webm`));
  console.log('clip', name, marks[name]);
}

const glide = async (page, dy, ms = 3000) => {
  const steps = Math.max(1, Math.round(ms / 40));
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await page.waitForTimeout(40);
  }
};
const typeSlow = (page, text) => page.keyboard.type(text, { delay: 55 });

// Signed in first, off camera: the mock sign-in page never appears.
await clip('live', async (page, mark) => {
  await page.goto(`${base}/auth/login`);
  await page.getByRole('button', { name: 'Authorize' }).click();
  await page.waitForURL(/\/app\/sync/);
  mark('sync');
  await page.getByRole('heading', { name: /All gathered/ }).waitFor({ timeout: 90_000 });
  mark('synced');
  await page.waitForTimeout(2500);
  await page.goto(`${base}/app`);
  await page.getByText('reviews given').waitFor();
  mark('year');
  await page.waitForTimeout(2000);
  await page.mouse.move(960, 600);
  await glide(page, 900, 4000);
  await page.waitForTimeout(1500);
  await page.goto(`${base}/app/receipt`);
  await page.getByRole('button', { name: 'Write my Year Receipt' }).waitFor();
  await page.waitForTimeout(1200);
  mark('write');
  await page.getByRole('button', { name: 'Write my Year Receipt' }).click();
  await page.getByRole('heading', { name: 'Verification report' }).waitFor({ timeout: 30_000 });
  mark('written');
  await page.waitForTimeout(6000);
  await page.goto(`${base}/app/privacy`);
  await page.getByRole('heading', { name: 'Delete everything' }).waitFor();
  await page.getByRole('heading', { name: 'Delete everything' }).scrollIntoViewIfNeeded();
  mark('privacy');
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Yes, delete it all' }).click();
  await page.waitForURL(/deleted=1/);
  mark('deleted');
  await page.waitForTimeout(3000);
});

await clip('landing', async (page, mark) => {
  await page.goto(base);
  await page.waitForTimeout(800);
  mark('start');
  await page.waitForTimeout(3000);
  await page.mouse.move(960, 600);
  await glide(page, 1400, 6000);
  await page.waitForTimeout(1500);
});

await clip('sampleYear', async (page, mark) => {
  await page.goto(`${base}/sample`);
  await page.getByText('reviews given').waitFor();
  mark('start');
  await page.waitForTimeout(3000);
  await page.mouse.move(960, 600);
  await glide(page, 1100, 5000);
  await page.waitForTimeout(2000);
});

await clip('sampleReceipt', async (page, mark) => {
  await page.goto(`${base}/sample/receipt`);
  await page.getByRole('heading', { name: 'Verification report' }).waitFor();
  mark('start');
  await page.waitForTimeout(5000);
  const marker = page.getByRole('button', { name: /show the proof/ }).nth(2);
  await marker.hover();
  await page.waitForTimeout(600);
  await marker.click();
  mark('proof');
  await page.waitForTimeout(3500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  // Try to sneak one past: an inflated number is cut, the true one is kept.
  const box = page.locator('#pg-text');
  await box.scrollIntoViewIfNeeded();
  await page.mouse.move(960, 540);
  await glide(page, 220, 800);
  await page.waitForTimeout(1200);
  mark('sneak');
  await page.locator('#pg-cite').selectOption('f-reviews');
  await box.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await typeSlow(page, 'I reviewed 90 pull requests this year.');
  mark('cut');
  await page.waitForTimeout(3500);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await typeSlow(page, 'I reviewed 61 pull requests this year.');
  mark('kept');
  await page.waitForTimeout(3500);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Export' }).click();
  mark('export');
  await page.waitForTimeout(3500);
  await page.keyboard.press('Escape');
});

await clip('engineering', async (page, mark) => {
  await page.goto(`${base}/engineering`);
  await page.waitForTimeout(800);
  mark('start');
  await page.waitForTimeout(2500);
  await page.mouse.move(960, 600);
  await glide(page, 1600, 7000);
  await page.waitForTimeout(1200);
});

writeFileSync(path.join(out, 'marks.json'), JSON.stringify(marks, null, 2));
await browser.close();
