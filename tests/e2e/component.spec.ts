import { expect, test, type Page } from '@playwright/test';
import type { QueryResult } from '../../src/core/index.js';
import { ask, guardNetwork, questionBox, replies } from './helpers.js';

// Pages in tests/e2e/site, built from source.
const site = 'http://127.0.0.1:4174/';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

const answered = (text: string, sources: { label: string; url: string }[] = []): QueryResult => ({
  status: 'answered',
  mode: 'lexical',
  blocks: [{ entryId: 'a', title: 'A', text, sources }],
  sources,
  candidates: [{ entryId: 'a', title: 'A', score: 1 }],
  suggestions: ['A follow-up?'],
});

test('plain HTML page configured with attributes', async ({ page, context }) => {
  const network = await guardNetwork(context, new URL(site).origin);
  const errors = collectErrors(page);
  await page.goto(`${site}plain.html`);

  const launcher = page.getByRole('button', { name: 'Questions?' });
  await expect(launcher).toBeVisible();
  await expect(page.locator('portfolio-assistant')).toHaveAttribute('theme', 'light');
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Plain HTML assistant' });
  await expect(dialog).toContainText('Welcome to the plain page.');

  const requestsBefore = network.sameOrigin.length;
  await dialog.getByRole('button', { name: 'What is Trail Log?' }).click();
  await expect(replies(page).last()).toContainText('desktop app for recording hikes');
  await expect(await ask(page, 'Where does Morgan work?')).toContainText('Northwind');
  // Without semantic search, answering makes no requests at all.
  expect(network.sameOrigin.slice(requestsBefore)).toEqual([]);
  expect(network.thirdParty).toEqual([]);
  expect(errors).toEqual([]);
});

test('React sets properties and updates them', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`${site}react.html`);

  const assistant = page.locator('portfolio-assistant');
  await expect(page.getByRole('region', { name: 'React assistant' })).toBeVisible();
  await expect(assistant).toHaveAttribute('theme', 'dark');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(assistant).toHaveAttribute('theme', 'light');

  await page.getByRole('button', { name: 'Where does Morgan work?' }).click();
  await expect(replies(page).last()).toContainText('Northwind Sample Co.');
  // Re-rendering with a new theme kept the conversation.
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(replies(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test.describe('states', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${site}states.html`);
    await expect(questionBox(page)).toBeVisible();
  });

  const questions = (page: Page) => page.evaluate(() => window.fixture.questions());
  const resolve = (page: Page, result: QueryResult) =>
    page.evaluate((value) => window.fixture.resolve(value), result);

  test('shows progress, ignores repeated submits and shows the answer', async ({ page }) => {
    const input = questionBox(page);
    await input.fill('First question');
    await input.press('Enter');
    await expect(page.getByText('Looking that up…')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await input.fill('Second question');
    await input.press('Enter');
    // The button is marked disabled but stays focusable, so a click must be forced.
    await page.getByRole('button', { name: 'Send' }).click({ force: true });
    expect(await questions(page)).toEqual(['First question']);
    // The unsent question stays in the box.
    await expect(input).toHaveValue('Second question');

    await resolve(page, answered('The approved answer.'));
    await expect(replies(page)).toHaveCount(1);
    await expect(replies(page).last()).toContainText('The approved answer.');
    await expect(page.getByText('Looking that up…')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'A follow-up?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  test('drops an answer that arrives after clearing', async ({ page }) => {
    await questionBox(page).fill('Slow question');
    await questionBox(page).press('Enter');
    await page.getByRole('button', { name: 'Clear conversation' }).click();
    expect(await page.evaluate(() => window.fixture.resets())).toBe(1);
    await resolve(page, answered('A stale answer.'));
    await expect(page.locator('.turn')).toHaveCount(0);
    await expect(page.getByText('A stale answer.')).toHaveCount(0);
    // A new question can be asked at once.
    await questionBox(page).fill('Next question');
    await questionBox(page).press('Enter');
    expect(await questions(page)).toEqual(['Next question']);
  });

  test('recovers from an error', async ({ page }) => {
    await questionBox(page).fill('Breaks');
    await questionBox(page).press('Enter');
    await page.evaluate(() => window.fixture.reject());
    const error = replies(page).last();
    await expect(error).toHaveText(/Something went wrong while answering/);
    await expect(error).not.toContainText('Breaks');

    await questionBox(page).fill('Works');
    await questionBox(page).press('Enter');
    await resolve(page, answered('Fine now.'));
    await expect(replies(page).last()).toContainText('Fine now.');
  });

  test('renders answers as text and links only safe URLs', async ({ page }) => {
    await questionBox(page).fill('<b>bold?</b>');
    await questionBox(page).press('Enter');
    await resolve(
      page,
      answered('<img src=x onerror="window.hacked=1"> Line one.\nLine two.', [
        { label: 'Good', url: 'https://example.com/good' },
        { label: 'Bad', url: 'javascript:window.hacked=1' },
      ]),
    );
    const reply = replies(page).last();
    await expect(reply).toContainText('<img src=x onerror="window.hacked=1"> Line one.');
    await expect(page.locator('.turn.visitor')).toHaveText(/<b>bold\?<\/b>/);
    expect(await page.locator('portfolio-assistant img, portfolio-assistant b').count()).toBe(0);
    await expect(reply.getByRole('link')).toHaveCount(1);
    await expect(reply.getByRole('link', { name: /Good/ })).toHaveAttribute(
      'href',
      'https://example.com/good',
    );
    await expect(reply.getByRole('listitem').filter({ hasText: 'Bad' })).toBeVisible();
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  });

  test('loads semantic search on focus and reports it without replacing answers', async ({
    page,
  }) => {
    const status = page.locator('.status');
    const announcement = page.getByRole('status');
    expect(await page.evaluate(() => window.fixture.loads())).toBe(0);
    await questionBox(page).focus();
    expect(await page.evaluate(() => window.fixture.loads())).toBe(1);

    await page.evaluate(() => {
      window.fixture.setStatus({ state: 'loading', loadedBytes: 40, totalBytes: 100 });
    });
    await expect(status).toHaveText('Loading smarter matching… 40% Answers work meanwhile.');
    await expect(announcement).toBeEmpty();

    await questionBox(page).fill('Asked while loading');
    await questionBox(page).press('Enter');
    await resolve(page, answered('Keyword answer.'));
    await expect(replies(page).last()).toContainText('Keyword answer.');

    await page.evaluate(() => {
      window.fixture.setStatus({ state: 'ready' });
    });
    await expect(announcement).toHaveText('Smarter matching is ready.');
    await expect(status).toBeHidden();
    await expect(replies(page)).toHaveCount(1);
    await expect(replies(page).last()).toContainText('Keyword answer.');

    await page.evaluate(() => {
      window.fixture.setStatus({ state: 'unavailable' });
    });
    await expect(status).toHaveText('Using keyword matching only.');
    await expect(announcement).toHaveText(
      'Smarter matching is unavailable. Keyword matching still works.',
    );
    expect(await page.evaluate(() => window.fixture.loads())).toBe(1);
  });
});

test('invalid knowledge shows a clear failure and an event', async ({ page }) => {
  await page.goto(`${site}states.html?invalid`);
  await expect(page.getByText('The assistant is unavailable right now.')).toBeVisible();
  await expect(questionBox(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.fixture.errors)).toEqual(['assistant-error']);
});
