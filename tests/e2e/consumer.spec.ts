// A site built from the packed package by tests/e2e/consumer/serve.js, under a non-root base path,
// with its own (fictional) knowledge base and the package's model assets.
import { expect, test } from '@playwright/test';
import { ask, guardNetwork } from './helpers.js';

const site = 'http://127.0.0.1:4175/apps/portfolio/';

test('a site built from the package answers from its own assets only', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const network = await guardNetwork(context, new URL(site).origin);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(site);

  await expect(await ask(page, 'Where does Casey work?')).toContainText(
    'senior backend engineer at Bluefin Sample Labs',
  );
  await expect
    .poll(
      () =>
        page.evaluate(() => document.querySelector('portfolio-assistant')?.semantic?.status.state),
      { timeout: 90_000 },
    )
    .toBe('ready');
  // Only semantic search answers this paraphrase.
  await expect(await ask(page, 'What did Casey major in at college?')).toContainText(
    "bachelor's degree in mathematics",
  );

  expect(network.thirdParty).toEqual([]);
  expect(errors).toEqual([]);
  const paths = network.sameOrigin.map(({ url }) => new URL(url).pathname);
  expect(paths.every((path) => path.startsWith('/apps/portfolio/'))).toBe(true);
  expect(paths).toContain('/apps/portfolio/assistant/model/model_quantized.onnx');
  const sent = network.sameOrigin.map(({ url, body }) => `${url} ${body}`).join(' ');
  expect(sent).not.toMatch(/major|college|Casey work/i);
});
