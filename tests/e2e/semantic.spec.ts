import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ask, guardNetwork, questionBox } from './helpers.js';

interface Match {
  entryId: string;
  score: number;
}

const sample = JSON.parse(
  readFileSync(new URL('../../examples/demo/knowledge-base.json', import.meta.url), 'utf8'),
) as { entries: { id: string; answer: string; aliases: string[] }[] };

function answerOf(entryId: string): string {
  const entry = sample.entries.find(({ id }) => id === entryId);
  if (!entry) throw new Error(entryId);
  return entry.answer;
}

const NO_MATCH = "I don't have an approved answer to that";

/** The state of the semantic retriever the demo gave the component. */
function semanticState(page: Page): Promise<string | undefined> {
  return page.evaluate(() => document.querySelector('portfolio-assistant')?.semantic?.status.state);
}

/** Raw semantic matches, asked through the component's retriever. */
function semanticMatches(page: Page, question: string): Promise<Match[]> {
  return page.evaluate(
    async (text) =>
      (await document.querySelector('portfolio-assistant')?.semantic?.retrieve(text)) as Match[],
    question,
  );
}

test.describe('semantic search', () => {
  test.setTimeout(120_000);

  test('finds paraphrases from local files only, and keeps questions private', async ({
    page,
    context,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    const network = await guardNetwork(context, origin);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('./');
    expect(await semanticState(page)).toBe('idle');

    const started = Date.now();
    // Focusing the question box starts the model; the first answer does not wait for it.
    const first = await ask(page, 'Which institution trained Morgan? zebrasentinel');
    await expect(first).toContainText(NO_MATCH);
    await expect(page.locator('.status')).toContainText('Loading smarter matching');
    await expect.poll(() => semanticState(page), { timeout: 60_000 }).toBe('ready');
    const coldMs = Date.now() - started;
    await expect(page.getByRole('status')).toHaveText('Smarter matching is ready.');
    // The answer already shown is not replaced.
    await expect(first).toContainText(NO_MATCH);

    const paraphrases = {
      'Who employs Morgan these days?': 'experience-northwind',
      "What's the best way of sending Morgan an email?": 'contact',
      'Has Morgan made any software for hikers?': 'project-trail-log',
      'What school did Morgan graduate from?': 'education-degree',
    };
    const warm: number[] = [];
    for (const [question, entryId] of Object.entries(paraphrases)) {
      const start = Date.now();
      await expect(await ask(page, question), question).toContainText(answerOf(entryId));
      warm.push(Date.now() - start);
    }
    // A similar entry is not an answer to an unsupported question.
    await expect(await ask(page, 'Does Morgan know Python?')).toContainText(NO_MATCH);

    // Each alias was embedded at build time in Node; the browser must produce the same vector.
    for (const { id, aliases } of sample.entries) {
      for (const alias of aliases) {
        const [best] = await semanticMatches(page, alias);
        expect(best?.entryId, alias).toBe(id);
        expect(best?.score, alias).toBeGreaterThan(0.9999);
      }
    }

    expect(network.thirdParty).toEqual([]);
    expect(errors).toEqual([]);
    const urls = network.sameOrigin.map(({ url }) => new URL(url).pathname);
    expect(urls.every((path) => path.startsWith('/Portfolio-Assistant/'))).toBe(true);
    const folder = urls
      .find((path) => path.endsWith('/assistant/knowledge.json'))
      ?.replace('knowledge.json', '');
    expect(folder).toMatch(/^\/Portfolio-Assistant\/[a-f0-9]{16}\/assistant\/$/);
    for (const file of [
      'model/model_quantized.onnx',
      'model/semantic-worker.js',
      'model/ort-wasm-simd-threaded.wasm',
      'semantic/vectors.bin',
    ]) {
      expect(urls).toContain(String(folder) + file);
    }
    // No question text appears in any request URL or body.
    const sent = network.sameOrigin.map(({ url, body }) => `${url} ${body}`).join(' ');
    expect(sent).not.toMatch(/zebrasentinel|institution|school|graduate|employs|hikers/i);
    expect(network.sameOrigin.filter(({ body }) => body)).toEqual([]);

    // Nothing about the conversation is stored.
    const stored = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookies: document.cookie,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }));
    expect(stored).toEqual({ local: 0, session: 0, cookies: '', databases: 0, caches: 0 });

    const assistantBytes = network.sameOrigin
      .filter(({ url }) => url.includes('/assistant/'))
      .reduce((total, { bytes }) => total + bytes, 0);
    const summary = `assistant files ${(assistantBytes / 1e6).toFixed(1)} MB uncompressed; model ready ${String(coldMs)} ms after the first question; warm questions ${warm.join(', ')} ms`;
    test.info().annotations.push({ type: 'measurement', description: summary });
    console.log(summary);
  });
});

test.describe('keyword matching keeps working when semantic search fails', () => {
  const failures: [string, (page: Page) => Promise<void>][] = [
    [
      'missing model',
      async (page) => {
        await page.route('**/model_quantized.onnx', (route) => route.fulfill({ status: 404 }));
      },
    ],
    [
      'changed model',
      async (page) => {
        await page.route('**/model_quantized.onnx', (route) =>
          route.fulfill({ body: Buffer.alloc(22_972_370) }),
        );
      },
    ],
    [
      'missing worker',
      async (page) => {
        await page.route('**/semantic-worker.js', (route) => route.fulfill({ status: 404 }));
      },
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
    ],
  ];

  for (const [name, breakIt] of failures) {
    test(name, async ({ page, context, baseURL }) => {
      const network = await guardNetwork(context, new URL(baseURL ?? '').origin);
      await breakIt(page);
      await page.goto('./');
      await expect(await ask(page, 'Where does Morgan work?')).toContainText(
        answerOf('experience-northwind'),
      );
      await expect(page.locator('.status')).toHaveText('Using keyword matching only.', {
        timeout: 60_000,
      });
      await expect(page.getByRole('status')).toHaveText(
        'Smarter matching is unavailable. Keyword matching still works.',
      );

      // Keyword matching still answers after the failure.
      await expect(await ask(page, 'What is Trail Log?')).toContainText(
        answerOf('project-trail-log'),
      );
      await expect(questionBox(page)).toBeEnabled();
      expect(network.thirdParty).toEqual([]);
      // Other downloads may still be in flight after the failure.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await context.unrouteAll({ behavior: 'ignoreErrors' });
    });
  }
});
