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

const scrollStory = (page: Page, progress: number) => page.locator('.sauce-story').evaluate((story, value) => {
  const top = story.getBoundingClientRect().top + scrollY;
  scrollTo({ top: top + (story.getBoundingClientRect().height - innerHeight) * value, behavior: 'instant' });
}, progress);

for (const [language, width, height] of [['en', 1366, 768], ['ar', 1440, 900], ['tr', 390, 844], ['tr', 1366, 768]] as const) {
  test(`Scroll story ${language} ${width}: pinned stage shows one beat at a time, forwards and back`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await openHome(page, language, 'no-preference');
    await expect(page.locator('.sauce-story[data-ready]')).toHaveCount(1, { timeout: 20_000 });
    const beats = ['.story-title', '.story-pour', '.story-season', '.story-stir', '.story-finale'];
    for (const [index, progress] of [[0, 0], [1, 0.3], [2, 0.55], [3, 0.76], [4, 0.98], [1, 0.3]] as const) {
      await scrollStory(page, progress);
      await expect(page.locator('.sauce-story')).toHaveAttribute('data-beat', String(index));
      for (const [other, selector] of beats.entries()) await expect(page.locator(selector)).toBeVisible({ visible: other === index });
      const box = (await page.locator(beats[index]!).locator('h1,h2').boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(Math.abs((await page.locator('.story-stage').boundingBox())!.y)).toBeLessThan(progress ? 2 : 140);
    }
    await scrollStory(page, 0.98);
    await page.locator('.story-finale a').click();
    await expect(page).toHaveURL('/lab');
    expect(errors).toEqual([]);
  });
}

test('Scroll story: reduced motion shows every step without pinning or 3D', async ({ page }) => {
  const errors = await openHome(page, 'en', 'reduce');
  for (const selector of ['.story-title', '.story-still', '.story-pour', '.story-season', '.story-stir', '.story-finale']) await expect(page.locator(selector)).toBeVisible();
  await expect(page.locator('.sauce-story canvas')).toHaveCount(0);
  expect((await page.locator('.sauce-story').boundingBox())!.height).toBeLessThan(1600);
  expect(errors).toEqual([]);
});

test('Scroll story: falls back to the plain layout when WebGL is unavailable', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  const errors = await openHome(page, 'en', 'no-preference');
  await expect(page.locator('.sauce-story.is-still')).toBeVisible();
  await expect(page.locator('.story-finale a')).toBeVisible();
  expect(errors).toEqual([]);
});
