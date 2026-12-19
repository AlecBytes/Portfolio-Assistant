import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ask, questionBox, replies, settleAnimations } from './helpers.js';

// These tests are about the component, so semantic search is kept from loading: the assistant
// answers with keyword matching. semantic.spec.ts covers the model.
test.beforeEach(async ({ page }) => {
  await page.route('**/assistant/model/**', (route) => route.fulfill({ status: 404 }));
});

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await expect(questionBox(page)).toBeVisible();
  return errors;
}

async function setMode(page: Page, mode: 'Inline' | 'Floating button') {
  await page.getByRole('radio', { name: mode }).check();
}

async function expectNoAxeViolations(page: Page) {
  // Mid-animation, text is partly transparent and would fail the contrast check.
  await settleAnimations(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.html).join(' | ')}`),
  ).toEqual([]);
}

test('renders the element using only same-origin requests', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin;
  const thirdParty: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.protocol === 'data:') {
      await route.fallback();
    } else {
      thirdParty.push(url.href);
      await route.abort();
    }
  });

  await page.goto('./', { waitUntil: 'networkidle' });

  await expect(page.getByRole('region', { name: 'Ask about Morgan Example' })).toBeVisible();
  await expect(page.getByRole('log', { name: 'Conversation' })).toContainText(
    'I answer only from approved information',
  );
  expect(thirdParty).toEqual([]);
  expect(errors).toEqual([]);
});

test('supporting sections follow the chat and link to the repository', async ({ page }) => {
  await open(page);
  await expect(page.locator('main > :first-child').locator('portfolio-assistant')).toBeVisible();
  await expect(page.locator('main > section > h2')).toHaveText([
    'How it works',
    'Underlying technology',
    'Use it on your site',
  ]);

  // The targets are checked without leaving the page.
  const repository = 'https://github.com/AlecBytes/Portfolio-Assistant';
  await expect(page.getByRole('link', { name: 'View source code' })).toHaveAttribute(
    'href',
    repository,
  );
  await expect(page.getByRole('link', { name: 'View installation instructions' })).toHaveAttribute(
    'href',
    `${repository}/blob/main/docs/integration.md#install-on-a-vite-site`,
  );
  const guide = readFileSync(new URL('../../docs/integration.md', import.meta.url), 'utf8');
  expect(guide).toMatch(/^## Install on a Vite site\r?$/m);

  // Setup code belongs in that guide, not on the page.
  await expect(page.locator('main').locator('pre, code')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /copy/i })).toHaveCount(0);
});

test('answers by keyboard with safe source links, without moving the page', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    window.scrollTo(0, 120);
  });
  const scrollY = await page.evaluate(() => window.scrollY);

  // Reach the question box from the page's last control with the keyboard.
  await page.getByRole('radio', { name: 'System' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Clear conversation' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('log', { name: 'Conversation' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'What projects has Morgan built?' })).toBeFocused();

  const input = questionBox(page);
  await input.focus();
  await page.keyboard.type('What is Trail Log built with?');
  await page.keyboard.press('Enter');
  const reply = replies(page).last();
  await expect(reply).toContainText('a desktop app for recording hikes, built with C# and .NET');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');

  const link = reply.getByRole('link', { name: 'Trail Log details (opens in a new tab)' });
  await expect(link).toHaveAttribute('href', 'https://example.com/projects/trail-log');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');

  // Focus is visible on the next control.
  await page.keyboard.press('Tab');
  const send = page.getByRole('button', { name: 'Send' });
  await expect(send).toBeFocused();
  expect(await send.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');

  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  expect(errors).toEqual([]);
});

test('explains no match, clarifies, follows up and clears', async ({ page }) => {
  await open(page);

  const noMatch = await ask(page, 'Does Morgan know Rust?');
  await expect(noMatch).toContainText(
    "I don't have an approved answer to that, so I can't say either way",
  );

  await page.getByRole('button', { name: 'What projects has Morgan built?' }).click();
  const clarify = replies(page).last();
  await expect(clarify).toContainText('Which would you like?');
  await expect(questionBox(page)).toBeFocused();
  await clarify.getByRole('button', { name: 'Trail Log' }).click();
  await expect(replies(page).last()).toContainText('recording hikes');

  // "it" means the project just answered.
  await expect(await ask(page, 'Is it released?')).toContainText('has not been released');

  await page.getByRole('button', { name: 'Clear conversation' }).click();
  await expect(page.locator('.turn')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Conversation cleared.');
  await expect(questionBox(page)).toBeFocused();
  // The engine forgot the project too, so "it" could be either.
  await expect(await ask(page, 'Is it released?')).toContainText('Which would you like?');
});

test('floating mode is a dialog that returns focus and keeps the conversation', async ({
  page,
  browserName,
}) => {
  await open(page);
  await ask(page, 'Where does Morgan work?');
  await setMode(page, 'Floating button');

  await expect(page.getByRole('region', { name: 'Ask about Morgan Example' })).toHaveCount(0);
  const launcher = page.getByRole('button', { name: 'Ask about Morgan Example' });
  await expect(launcher).toHaveAttribute('aria-expanded', 'false');
  await launcher.click();

  const dialog = page.getByRole('dialog', { name: 'Ask about Morgan Example' });
  await expect(dialog).toBeVisible();
  await expect(launcher).toHaveAttribute('aria-expanded', 'true');
  await expect(questionBox(page)).toBeFocused();
  // Switching modes kept the conversation.
  await expect(dialog).toContainText('Northwind Sample Co.');

  // Tab reaches every control in order.
  await page.getByRole('button', { name: 'Clear conversation' }).focus();
  const order: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const active = document.querySelector('portfolio-assistant')?.shadowRoot?.activeElement;
      return active?.getAttribute('aria-label') ?? active?.textContent.trim() ?? '';
    });
    order.push(focused);
    if (focused === 'Send') break;
  }
  const suggestions = await dialog.locator('.suggestions button').allTextContents();
  expect(suggestions.length).toBeGreaterThan(0);
  // Firefox and WebKit, as Playwright runs them, skip links on Tab, as Safari does by default.
  const link = 'Work history (opens in a new tab)';
  expect(order.filter((name) => name !== link)).toEqual([
    'Close',
    'Conversation',
    ...suggestions.map((text) => text.trim()),
    '',
    'Send',
  ]);
  if (browserName === 'chromium') expect(order[2]).toBe(link);
  await expect(dialog.getByRole('button', { name: 'Send' })).toBeFocused();
  // Focus never reaches the page behind the modal dialog. Past the last control it may leave for
  // the browser's own interface, leaving nothing in the page focused; where it comes back in
  // differs between browsers.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => {
        const host = document.querySelector('portfolio-assistant');
        const inner = host?.shadowRoot?.activeElement;
        if (inner) return Boolean(inner.closest('dialog'));
        return document.activeElement === document.body || document.activeElement === null;
      }),
    ).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(launcher).toBeFocused();
  await expect(launcher).toHaveAttribute('aria-expanded', 'false');

  await launcher.press('Enter');
  await expect(dialog).toContainText('Northwind Sample Co.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect(launcher).toBeFocused();
});

test.describe('small screens', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test('fit without page overflow in both modes', async ({ page }) => {
    await open(page);
    await ask(page, 'What is Task Organizer built with?');
    const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await pageWidth()).toBeLessThanOrEqual(360);
    for (const section of await page.locator('main section').all()) {
      const overflow = await section.evaluate((node) => node.scrollWidth - node.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    }
    const region = await page
      .getByRole('region', { name: 'Ask about Morgan Example' })
      .boundingBox();
    expect(region?.width).toBeLessThanOrEqual(360);

    await setMode(page, 'Floating button');
    await page.getByRole('button', { name: 'Ask about Morgan Example' }).click();
    await settleAnimations(page);
    const dialog = await page.getByRole('dialog').boundingBox();
    expect(dialog).toEqual({ x: 0, y: 0, width: 360, height: 640 });
    await expect(questionBox(page)).toBeInViewport();
    expect(await pageWidth()).toBeLessThanOrEqual(360);
  });
});

test('themes follow the setting, the system and custom properties', async ({ page }) => {
  await open(page);
  const panel = page.locator('.panel');
  const background = () => panel.evaluate((element) => getComputedStyle(element).backgroundColor);
  const light = 'rgb(255, 255, 255)';
  const dark = 'rgb(21, 24, 28)';

  await page.emulateMedia({ colorScheme: 'light' });
  expect(await background()).toBe(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await background()).toBe(dark);
  await page.getByRole('radio', { name: 'Light' }).check();
  expect(await background()).toBe(light);
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await background()).toBe(dark);

  await page.locator('portfolio-assistant').evaluate((element) => {
    (element as HTMLElement).style.setProperty('--pa-color-accent', 'rgb(90, 30, 120)');
  });
  const send = page.getByRole('button', { name: 'Send' });
  expect(await send.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    'rgb(90, 30, 120)',
  );
});

test('honors reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await setMode(page, 'Floating button');
  await page.getByRole('button', { name: 'Ask about Morgan Example' }).click();
  const dialog = page.locator('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
});

test.describe('accessibility scan', () => {
  for (const theme of ['Light', 'Dark'] as const) {
    test(`inline and floating, ${theme.toLowerCase()} theme`, async ({ page }) => {
      await open(page);
      await page.getByRole('radio', { name: theme }).check();
      await ask(page, 'What is Trail Log?');
      await ask(page, 'Does Morgan know Rust?');
      await expectNoAxeViolations(page);

      await setMode(page, 'Floating button');
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Ask about Morgan Example' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }
});
