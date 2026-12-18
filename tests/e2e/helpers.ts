import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

/** Blocks and records every request to another origin, including requests from workers. */
export async function guardNetwork(context: BrowserContext, origin: string) {
  const thirdParty: string[] = [];
  const sameOrigin: { url: string; body: string; bytes: number }[] = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin && url.protocol !== 'data:') {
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
