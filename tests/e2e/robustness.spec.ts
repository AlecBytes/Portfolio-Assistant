// Browser compatibility, privacy and failure handling, on the production demo build in every
// browser project. semantic.spec.ts covers search quality and asset failures.
import { createHash } from 'node:crypto';
import { expect, test, type Page, type Route } from '@playwright/test';
import { ask, guardNetwork, questionBox, replies, timedAsk } from './helpers.js';

const WORK = 'Morgan has worked as a software engineer at Northwind Sample Co. since 2021';
const DEGREE = "Morgan earned a bachelor's degree in computer science";
const TRAIL_LOG = 'Trail Log is a personal project by Morgan';

function semanticState(page: Page): Promise<string | undefined> {
  return page.evaluate(() => document.querySelector('portfolio-assistant')?.semantic?.status.state);
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Holds the model download until `release` is called. */
async function holdModel(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/model_quantized.onnx', async (route: Route) => {
    await released;
    await route.continue().catch(() => {});
  });
  return release;
}

test('the network guard records attempts, from the page and from workers', async ({
  page,
  context,
  baseURL,
}) => {
  const network = await guardNetwork(context, new URL(baseURL ?? '').origin);
  await page.goto('./');
  await page.evaluate(() => {
    void fetch('https://fetch.invalid/question').catch(() => {});
    new Image().src = 'https://image.invalid/pixel.png';
    const worker = `fetch('https://worker.invalid/question').catch(() => {})`;
    new Worker(URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })));
  });
  // Blocked requests are recorded even though none succeeds.
  await expect
    .poll(() => [...network.thirdParty].sort())
    .toEqual([
      'https://fetch.invalid/question',
      'https://image.invalid/pixel.png',
      'https://worker.invalid/question',
    ]);
});

test('runs under a strict Content Security Policy without violations', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  const reports: string[] = [];
  // Browsers send violation reports to this address on the same origin; none should arrive.
  await page.route('**/csp-report', async (route) => {
    reports.push(route.request().postData() ?? '');
    await route.fulfill({ status: 204 });
  });
  const addPolicy = async (route: Route, hashes: string[] = []) => {
    const response = await route.fetch();
    const policy = [
      "default-src 'none'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "worker-src 'self'",
      "connect-src 'self'",
      `style-src 'self' ${hashes.join(' ')}`,
      "img-src 'self' data:",
      "base-uri 'none'",
      "form-action 'none'",
      'report-uri /csp-report',
    ].join('; ');
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': policy },
    });
  };
  // The demo page has one inline style element; allow exactly that one by its hash.
  await page.route(baseURL ?? '', async (route) => {
    const html = await (await route.fetch()).text();
    const hashes = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(
      ([, css]) =>
        `'sha256-${createHash('sha256')
          .update(css ?? '')
          .digest('base64')}'`,
    );
    await addPolicy(route, hashes);
  });
  await page.route('**/semantic-worker.js', (route) => addPolicy(route));
  const violations: string[] = [];
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { violations: string[] }).violations = seen;
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });

  await page.goto('./');
  await expect(await ask(page, 'Where does Morgan work?')).toContainText(WORK);
  await expect.poll(() => semanticState(page), { timeout: 90_000 }).toBe('ready');
  // A paraphrase only semantic search answers, so the worker and WebAssembly ran.
  await expect(await ask(page, 'Has Morgan made any software for hikers?')).toContainText(
    TRAIL_LOG,
  );
  await page.getByRole('radio', { name: 'Floating button' }).check();
  await page.getByRole('button', { name: 'Ask about Morgan Example' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { violations?: string[] }).violations ?? [],
    )),
  );
  expect(violations).toEqual([]);
  expect(reports).toEqual([]);
  expect(errors).toEqual([]);
});

for (const missing of ['WebAssembly', 'Worker']) {
  test(`answers with keyword matching where ${missing} is unavailable`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.addInitScript((name) => {
      Reflect.deleteProperty(globalThis, name);
    }, missing);
    await page.goto('./');
    await expect(await ask(page, 'Where does Morgan work?')).toContainText(WORK);
    await expect(page.locator('.status')).toHaveText('Using keyword matching only.', {
      timeout: 30_000,
    });
    await expect(await ask(page, 'What is Trail Log?')).toContainText('Trail Log is');
    expect(errors).toEqual([]);
  });
}

test('answers at once on a slow network while the model downloads', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  const release = await holdModel(page);
  await page.goto('./');
  await questionBox(page).focus();
  await expect(page.locator('.status')).toContainText('Loading smarter matching');

  const { ms, text } = await timedAsk(page, 'Where does Morgan work?');
  expect(text).toContain(WORK);
  // Keyword answers do not wait for the model.
  expect(ms).toBeLessThan(1_000);
  await expect(page.locator('.status')).toContainText('Loading smarter matching');
  expect(await semanticState(page)).toBe('loading');

  release();
  await expect.poll(() => semanticState(page), { timeout: 90_000 }).toBe('ready');
  await expect(replies(page).first()).toContainText(WORK);
  expect(errors).toEqual([]);
});

test('disposing semantic search while it loads stops the worker and keeps keyword answers', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const release = await holdModel(page);
  await page.goto('./');
  const workerClosed = new Promise<void>((resolve) => {
    page.on('worker', (worker) => {
      worker.on('close', () => {
        resolve();
      });
    });
  });
  await questionBox(page).focus();
  await expect.poll(() => page.workers().length).toBe(1);
  await page.evaluate(() => {
    // The demo gives the component the retriever from createSemanticRetriever, which has dispose.
    const semantic = document.querySelector('portfolio-assistant')?.semantic as
      { dispose(): void } | undefined;
    semantic?.dispose();
  });
  await workerClosed;
  release();

  expect(await semanticState(page)).toBe('disposed');
  await expect(page.locator('.status')).toHaveText('Using keyword matching only.');
  await expect(await ask(page, 'Where does Morgan work?')).toContainText(WORK);
  expect(page.workers()).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('a newer semantic query replaces one still waiting', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./');
  await questionBox(page).focus();
  await expect.poll(() => semanticState(page), { timeout: 90_000 }).toBe('ready');
  const outcomes = await page.evaluate(async () => {
    const semantic = document.querySelector('portfolio-assistant')?.semantic;
    if (!semantic) throw new Error('No semantic retriever');
    const settled = await Promise.allSettled(
      ['first question', 'second question', 'Who employs Morgan these days?'].map((text) =>
        semantic.retrieve(text),
      ),
    );
    return settled.map((outcome) =>
      outcome.status === 'fulfilled'
        ? (outcome.value[0]?.entryId ?? 'none')
        : (outcome.reason as Error).message,
    );
  });
  // The first runs at once, the second is replaced while waiting, and the last one runs.
  expect(outcomes[1]).toMatch(/superseded|replaced/i);
  expect(outcomes[2]).toBe('experience-northwind');
});

test('opens, closes and clears repeatedly without leaks or lost focus', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('**/assistant/model/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('./');
  await page.getByRole('radio', { name: 'Floating button' }).check();
  const launcher = page.getByRole('button', { name: 'Ask about Morgan Example' });
  const dialog = page.getByRole('dialog', { name: 'Ask about Morgan Example' });

  for (let round = 1; round <= 6; round++) {
    await launcher.click();
    await expect(dialog).toBeVisible();
    await expect(questionBox(page)).toBeFocused();
    await ask(page, round % 2 ? 'Where does Morgan work?' : 'What did Morgan study?');
    await expect(replies(page)).toHaveCount(round);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(launcher).toBeFocused();
  }

  await launcher.click();
  await page.getByRole('button', { name: 'Clear conversation' }).click();
  await expect(replies(page)).toHaveCount(0);
  await expect(await ask(page, 'Is it released?')).toContainText('Which would you like?');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('radio', { name: 'Inline' }).check();
  await expect(page.getByRole('region', { name: 'Ask about Morgan Example' })).toBeVisible();
  await expect(replies(page)).toHaveCount(1);
  // One dialog, one form, and the semantic worker at most.
  expect(
    await page.evaluate(() => {
      const root = document.querySelector('portfolio-assistant')?.shadowRoot;
      return root?.querySelectorAll('dialog, form').length;
    }),
  ).toBeLessThanOrEqual(1);
  expect(page.workers().length).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('phone smoke test: the floating assistant answers by touch @mobile', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('**/assistant/model/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('./');
  await page.getByRole('radio', { name: 'Floating button' }).check();
  const launcher = page.getByRole('button', { name: 'Ask about Morgan Example' });
  await launcher.tap();
  const dialog = page.getByRole('dialog', { name: 'Ask about Morgan Example' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  expect(box?.width).toBeCloseTo(viewport?.width ?? 0, 0);

  await dialog.getByRole('button', { name: 'What did Morgan study?' }).tap();
  await expect(replies(page).last()).toContainText(DEGREE);
  await dialog.getByRole('button', { name: 'Close' }).tap();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    viewport?.width ?? 0,
  );
  expect(errors).toEqual([]);
});

test('shows markup in a question as text and never runs it', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('**/assistant/model/**', (route) => route.fulfill({ status: 404 }));
  let dialogs = 0;
  page.on('dialog', (dialog) => {
    dialogs++;
    void dialog.dismiss();
  });
  await page.goto('./');
  const markup =
    '<img src=x onerror="window.hacked=1"><script>alert(1)</script> Where does Morgan work?';
  const reply = await ask(page, markup);
  await expect(page.locator('.turn.visitor').last()).toContainText(markup);
  await expect(reply).toBeVisible();
  expect(await page.locator('portfolio-assistant img, portfolio-assistant script').count()).toBe(0);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  expect(dialogs).toBe(0);
  expect(errors).toEqual([]);
});
