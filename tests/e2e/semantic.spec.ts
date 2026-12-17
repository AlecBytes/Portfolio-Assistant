import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

interface Match {
  entryId: string;
  score: number;
}

const sample = JSON.parse(
  readFileSync(new URL('../../examples/demo/knowledge-base.json', import.meta.url), 'utf8'),
) as { entries: { id: string; aliases: string[] }[] };

/** Blocks and records every request to another origin, including requests from workers. */
async function guardNetwork(context: BrowserContext, origin: string) {
  const thirdParty: string[] = [];
  const sameOrigin: { url: string; bytes: number }[] = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin && url.protocol !== 'data:') {
      thirdParty.push(url.href);
      await route.abort();
      return;
    }
    const response = await route.fetch();
    sameOrigin.push({ url: url.pathname, bytes: (await response.body()).byteLength });
    await route.fulfill({ response });
  });
  return { thirdParty, sameOrigin };
}

async function ask(page: Page, question: string) {
  await page.getByLabel('Question').fill(question);
  await page.getByRole('button', { name: 'Search' }).click();
}

async function semanticMatches(page: Page): Promise<Match[]> {
  const output = page.locator('#semantic');
  await expect(output).toHaveText(/\S/, { timeout: 60_000 });
  return JSON.parse((await output.textContent()) ?? '') as Match[];
}

interface EngineResult {
  status: string;
  mode?: string;
  blocks?: { entryId: string }[];
}

async function engineResult(page: Page): Promise<EngineResult> {
  const output = page.locator('#answer');
  await expect(output).toHaveText(/"status"/);
  return JSON.parse((await output.textContent()) ?? '') as EngineResult;
}

test.describe('semantic search', () => {
  test.setTimeout(120_000);

  test('finds paraphrases from local files only', async ({ page, context, baseURL }) => {
    const origin = new URL(baseURL ?? '').origin;
    const network = await guardNetwork(context, origin);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('./');

    const started = Date.now();
    await ask(page, 'What school did Morgan graduate from?');
    // The model is still loading, so the engine answers lexically at once.
    expect(await engineResult(page)).toMatchObject({ status: 'unknown', mode: 'lexical' });
    expect((await semanticMatches(page))[0]?.entryId).toBe('education-degree');
    const coldMs = Date.now() - started;
    await expect(page.locator('#semantic-status')).toHaveText('ready');

    const paraphrases = {
      'Who employs Morgan these days?': 'experience-northwind',
      "What's the best way of sending Morgan an email?": 'contact',
      'Has Morgan made any software for hikers?': 'project-trail-log',
    };
    const warm: number[] = [];
    for (const [question, entryId] of Object.entries(paraphrases)) {
      const start = Date.now();
      await ask(page, question);
      expect((await semanticMatches(page))[0]?.entryId, question).toBe(entryId);
      warm.push(Date.now() - start);
      // With the model ready, the engine answers from approved entries using both searches.
      expect(await engineResult(page), question).toMatchObject({
        status: 'answered',
        mode: 'hybrid',
        blocks: [{ entryId }],
      });
    }
    await ask(page, 'What school did Morgan graduate from?');
    expect(await engineResult(page)).toMatchObject({
      status: 'answered',
      blocks: [{ entryId: 'education-degree' }],
    });
    // A similar entry is not an answer to an unsupported question.
    await ask(page, 'Does Morgan know Python?');
    expect(await engineResult(page)).toMatchObject({ status: 'unknown', mode: 'hybrid' });

    // Each alias was embedded at build time in Node; the browser must produce the same vector.
    for (const { id, aliases } of sample.entries) {
      for (const alias of aliases) {
        await ask(page, alias);
        const [best] = await semanticMatches(page);
        expect(best?.entryId, alias).toBe(id);
        expect(best?.score, alias).toBeGreaterThan(0.9999);
      }
    }

    expect(network.thirdParty).toEqual([]);
    expect(errors).toEqual([]);
    const paths = network.sameOrigin.map(({ url }) => url);
    expect(paths.every((path) => path.startsWith('/Portfolio-Assistant/'))).toBe(true);
    expect(paths).toContain('/Portfolio-Assistant/assistant/model/model_quantized.onnx');
    // No question text appears in any request.
    expect(paths.join(' ')).not.toMatch(/school|graduate|employs/i);

    const assistantBytes = network.sameOrigin
      .filter(({ url }) => url.includes('/assistant/'))
      .reduce((total, { bytes }) => total + bytes, 0);
    const summary = `assistant files ${(assistantBytes / 1e6).toFixed(1)} MB uncompressed; first query ${String(coldMs)} ms; warm queries ${warm.join(', ')} ms`;
    test.info().annotations.push({ type: 'measurement', description: summary });
    console.log(summary);
  });
});

test.describe('keyword search keeps working when semantic search fails', () => {
  const failures: [string, (page: Page) => Promise<void>, string][] = [
    [
      'missing model',
      async (page) => {
        await page.route('**/model_quantized.onnx', (route) => route.fulfill({ status: 404 }));
      },
      'missing-asset',
    ],
    [
      'changed model',
      async (page) => {
        await page.route('**/model_quantized.onnx', (route) =>
          route.fulfill({ body: Buffer.alloc(22_972_370) }),
        );
      },
      'invalid-asset',
    ],
    [
      'missing worker',
      async (page) => {
        await page.route('**/semantic-worker.js', (route) => route.fulfill({ status: 404 }));
      },
      'worker-error',
    ],
    [
      'vectors from other content',
      async (page) => {
        await page.route('**/assistant/manifest.json', async (route) => {
          const response = await route.fetch();
          const manifest = (await response.json()) as {
            artifacts: { semantic: { metadata: Record<string, unknown> } };
          };
          manifest.artifacts.semantic.metadata.revision = 'other';
          await route.fulfill({ response, json: manifest });
        });
      },
      'index-mismatch',
    ],
  ];

  for (const [name, breakIt, reason] of failures) {
    test(name, async ({ page, context, baseURL }) => {
      const network = await guardNetwork(context, new URL(baseURL ?? '').origin);
      await breakIt(page);
      await page.goto('./');
      await ask(page, 'Where does Morgan work?');
      expect(await engineResult(page)).toMatchObject({ status: 'answered', mode: 'lexical' });
      await expect(page.locator('#semantic-status')).toHaveText(`unavailable (${reason})`, {
        timeout: 60_000,
      });
      await expect(page.locator('#semantic')).toHaveText(/Not available/);

      // Keyword search still answers after the failure.
      await ask(page, 'What is Trail Log?');
      await expect(page.locator('#answer')).toContainText('project-trail-log');
      expect(network.thirdParty).toEqual([]);
      // Other downloads may still be in flight after the failure.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await context.unrouteAll({ behavior: 'ignoreErrors' });
    });
  }
});
