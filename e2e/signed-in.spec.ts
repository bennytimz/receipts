import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// One person's whole journey, in order: sign in, sync, write, hit the cap,
// export, delete. Runs against Mock GitHub.
test.describe.configure({ mode: 'serial' });

test('sign in, sync, write, cap, export and delete', async ({ page }) => {
  await page.goto('/connect');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('exactly what Receipts can see');
  await page.getByRole('link', { name: /Continue to GitHub/ }).click();

  // Mock GitHub's consent page.
  await page.getByRole('button', { name: 'Authorize' }).click();

  await expect(page).toHaveURL(/\/app\/sync$/);
  await expect(page.getByText(/Found \d+ pull requests/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('All gathered', { timeout: 45_000 });
  await page.getByRole('link', { name: /See your year/ }).click();

  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText('reviews given')).toBeVisible();

  // Write the first receipt.
  await page.goto('/app/receipt');
  await page.getByRole('button', { name: 'Write my Year Receipt' }).click();
  const receipt = page.getByRole('document', { name: /Year Receipt/ });
  await expect(receipt).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Verification report' })).toBeVisible();
  // The fixture model invents one claim; the verifier must cut it.
  await expect(page.getByText(/claims? removed/)).toBeVisible();

  // One fresh draft a day: the button rests, and the server refuses too.
  await expect(page.getByRole('button', { name: 'Write a fresh draft' })).toBeDisabled();

  // Keep something from yesterday, so the evidence changes (an unchanged
  // year returns the cached draft instead, at no cost).
  await page.goto('/app/today');
  await page
    .getByRole('list', { name: /Yesterday’s activity/ })
    .getByRole('button')
    .first()
    .click();
  await page.getByLabel(/One line about yesterday/).fill('Helped the data team debug a flaky deploy');
  await page.getByRole('button', { name: /Keep 1 for my year/ }).click();
  await expect(page.getByText('Kept. See you tomorrow.')).toBeVisible();
  const capped = await page.evaluate(async () => {
    const csrf = /rcpt_csrf=([^;]+)/.exec(document.cookie)?.[1] ?? '';
    const r = await fetch('/api/receipt/generate', { method: 'POST', headers: { 'x-csrf-token': csrf } });
    return { status: r.status, body: (await r.json()) as { error?: string; message?: string } };
  });
  expect(capped.status).toBe(429);
  expect(capped.body.error).toBe('capped');
  await page.goto('/app/receipt');
  await expect(page.getByText(capped.body.message ?? '').first()).toBeVisible();

  // Export as Markdown, with footnotes.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /Download Markdown/ }).click(),
  ]);
  const md = await readFile((await download.path()) ?? '', 'utf8');
  expect(md).toMatch(/^# .+ — 2026 in review/);
  expect(md).toMatch(/\[\^1\]: /);

  // Delete everything.
  await page.goto('/app/privacy');
  await expect(page.getByRole('row', { name: /Activity/ })).toContainText(/\d/);
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByRole('button', { name: 'Yes, delete it all' }).click();
  await expect(page).toHaveURL(/\/(\?deleted=1)?$/);
  const me = await page.request.get('/api/me');
  expect(me.status()).toBe(401);
});
