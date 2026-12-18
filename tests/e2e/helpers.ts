import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

/** Blocks and records every request to another origin, including requests from workers. */
export async function guardNetwork(context: BrowserContext, origin: string) {
  const thirdParty: string[] = [];
  const sameOrigin: { url: string; body: string; bytes: number }[] = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // Data and blob URLs are made in the page and never reach the network.
    if (url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
      return;
    }
    if (url.origin !== origin) {
      thirdParty.push(url.href);
      await route.abort();
      return;
    }
    const response = await route.fetch();
    sameOrigin.push({
      url: url.href,
      body: request.postData() ?? '',
      bytes: (await response.body()).byteLength,
    });
    await route.fulfill({ response });
  });
  return { thirdParty, sameOrigin };
}

export function questionBox(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Your question' });
}

export function replies(page: Page): Locator {
  return page.locator('.turn.assistant');
}

/** Asks a question with the keyboard and returns the reply. */
export async function ask(page: Page, question: string): Promise<Locator> {
  const before = await replies(page).count();
  const input = questionBox(page);
  await input.fill(question);
  await input.press('Enter');
  await expect(replies(page)).toHaveCount(before + 1);
  return replies(page).last();
}

/** Waits for running animations, including those in shadow roots, to finish. */
export async function settleAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // A document's animations do not include those in shadow roots.
    const roots = [...document.querySelectorAll('*')].flatMap((element) =>
      element.shadowRoot ? [element.shadowRoot] : [],
    );
    const animations = [document, ...roots].flatMap((root) => root.getAnimations());
    await Promise.all(animations.map((animation) => animation.finished));
  });
}

/**
 * Asks a question by submitting the form, and measures in the page the time from submitting to
 * the frame that shows the reply. Returns the reply's text.
 */
export function timedAsk(page: Page, question: string): Promise<{ ms: number; text: string }> {
  return page.evaluate(async (text) => {
    const root = document.querySelector('portfolio-assistant')?.shadowRoot;
    const input = root?.querySelector('input');
    if (!root || !input?.form) throw new Error('The assistant is not on the page.');
    const before = root.querySelectorAll('.turn.assistant').length;
    const shown = new Promise<number>((resolve) => {
      const observer = new MutationObserver(() => {
        if (root.querySelectorAll('.turn.assistant').length > before) {
          observer.disconnect();
          // The reply is painted in the next frame.
          requestAnimationFrame(() => {
            resolve(performance.now());
          });
        }
      });
      observer.observe(root, { childList: true, subtree: true });
    });
    input.value = text;
    const start = performance.now();
    input.form.requestSubmit();
    const end = await shown;
    return {
      ms: end - start,
      text: root.querySelectorAll('.turn.assistant')[before]?.textContent ?? '',
    };
  }, question);
}

/** The value at a percentile of the samples, by the nearest-rank method. */
export function percentile(samples: readonly number[], p: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;
}
