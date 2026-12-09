import { expect, test } from '@playwright/test';

test('a visitor reads Sam’s sample year without signing in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Receipts remembers');
  await page
    .getByRole('link', { name: /See a sample year/ })
    .first()
    .click();

  await expect(page).toHaveURL(/\/sample$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sam Okafor’s 2026');
  await expect(page.getByText('reviews given')).toBeVisible();

  await page.getByRole('link', { name: /Read Sam’s Year Receipt/ }).click();
  await expect(page).toHaveURL(/\/sample\/receipt$/);
  const receipt = page.getByRole('document', { name: /Year Receipt, 2026/ });
  await expect(receipt).toBeVisible();

  // Every line carries a receipt; opening one shows the proof.
  const marker = receipt.getByRole('button', { name: /show the proof/ }).first();
  await marker.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The verifier playground cuts an inflated number, and keeps the true one.
  const line = page.getByLabel('Your line');
  await line.fill('I reviewed 73 pull requests this year.');
  await expect(page.getByRole('status').filter({ hasText: 'Cut' })).toContainText('73');
  await line.fill('I reviewed 61 pull requests this year.');
  await expect(page.getByRole('status').filter({ hasText: 'Kept' })).toBeVisible();
});

test('the sample’s Today’s Receipt keeps items without an account', async ({ page }) => {
  await page.goto('/sample/today');
  const first = page
    .getByRole('list', { name: /Yesterday’s activity/ })
    .getByRole('button')
    .first();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel(/One line about yesterday/).fill('Paired with Kofi on the cache bug');
  await page.getByRole('button', { name: /Keep 1 for my year/ }).click();
  await expect(page.getByText('Kept. See you tomorrow.')).toBeVisible();
});

test('unknown pages get the receipt-shaped 404', async ({ page }) => {
  const res = await page.goto('/definitely-not-here');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Page not found');
});
