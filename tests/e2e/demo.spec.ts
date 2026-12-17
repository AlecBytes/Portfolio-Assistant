import { expect, test } from '@playwright/test';

test('demo renders the element using only same-origin requests', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin;
  const thirdParty: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.protocol === 'data:') {
      await route.continue();
    } else {
      thirdParty.push(url.href);
      await route.abort();
    }
  });

  await page.goto('./', { waitUntil: 'networkidle' });

  await expect(page.getByRole('region', { name: 'Ask about Morgan Example' })).toBeVisible();
  expect(thirdParty).toEqual([]);
  expect(errors).toEqual([]);
});
