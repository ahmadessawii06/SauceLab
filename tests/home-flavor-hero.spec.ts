import { test, expect, type Page } from '@playwright/test';
import { seedProducts } from '@saucelab/shared';

async function openHome(page: Page, language: string, reducedMotion: 'reduce' | 'no-preference') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion });
  await page.route('**/api/**', (route) => new URL(route.request().url()).pathname === '/api/products'
    ? route.fulfill({ json: { data: seedProducts, meta: { count: 10, total: 10, source: 'mongodb' } } })
    : route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE' } } }));
  await page.addInitScript((value) => localStorage.setItem('saucelab.language', value), language);
  await page.goto('/');
  return errors;
}

for (const language of ['en', 'ar', 'tr']) {
  test(`Flavor hero ${language}: every sauce fits, stays legible and links to its Lab selection`, async ({ page }) => {
    const errors = await openHome(page, language, 'reduce');
    const hero = page.locator('.flavor-hero');
    for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844]]) {
      await page.setViewportSize({ width: width!, height: height! });
      for (const product of seedProducts) {
        const name = product.names[language as 'en' | 'ar' | 'tr'];
        await page.locator('.flavor-choices').getByRole('button', { name, exact: true }).click();
        await expect(hero).toHaveAttribute('data-flavor', product.id);
        await expect(page.locator('.flavor-current')).toHaveText(name);
        await expect(page.locator('.flavor-panel > a')).toHaveAttribute('href', `/lab?product=${product.id}`);
        await expect.poll(() => page.locator('.flavor-name span').evaluateAll((halves) => halves.every((half) => {
          const box = half.getBoundingClientRect();
          return box.width > 20 && box.left >= -1 && box.right <= innerWidth + 1;
        }))).toBe(true);
      }
      expect((await hero.boundingBox())!.width).toBeLessThanOrEqual(width!);
    }
    await expect(page.locator('.flavor-hero[data-ready]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('Flavor hero: 3D stage starts and arrows, keys, dragging and rapid picks change the sauce', async ({ page }) => {
  const errors = await openHome(page, 'en', 'no-preference');
  const hero = page.locator('.flavor-hero');
  await expect(page.locator('.flavor-hero[data-ready]')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Next sauce' }).click();
  await expect(hero).toHaveAttribute('data-flavor', 'mustard');
  await page.keyboard.press('ArrowLeft');
  await expect(hero).toHaveAttribute('data-flavor', 'hot-chili');
  await page.mouse.move(700, 330);
  await page.mouse.down();
  await page.mouse.move(520, 330, { steps: 6 });
  await page.mouse.up();
  await expect(hero).toHaveAttribute('data-flavor', 'mustard');
  for (const index of [3, 5, 9]) await page.locator('.flavor-choices button').nth(index).click();
  await expect(hero).toHaveAttribute('data-flavor', 'mexicano');
  await expect(page.locator('.flavor-wave')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Flavor hero: the original photo remains when WebGL is unavailable', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  const errors = await openHome(page, 'en', 'no-preference');
  await page.getByRole('button', { name: 'Next sauce' }).click();
  await expect(page.locator('.flavor-hero')).toHaveAttribute('data-flavor', 'mustard');
  await expect(page.locator('.flavor-still')).toBeVisible();
  expect(errors).toEqual([]);
});
