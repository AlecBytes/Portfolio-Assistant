// Measures response times and responsiveness on the production demo build, in each browser. The
// results are printed and attached to the report; docs/performance.md records them with the
// machine they were measured on. The limits here only catch gross regressions, such as answers
// waiting for the model; the targets in docs/testing.md apply to the reference machine.
import { expect, test, type Page } from '@playwright/test';
import { percentile, questionBox, timedAsk } from './helpers.js';

const KEYWORD_QUESTIONS = [
  'Where does Morgan work?',
  'What is Trail Log built with?',
  'Does Morgan know TypeScript?',
  'What did Morgan study?',
  'Is Task Organizer released?',
  'How can I contact Morgan?',
  'Does Morgan know Python?',
  'Tell me about the hiking app',
  'What programming languages can Morgan use?',
  'Where did Morgan go to colege?',
];
const PARAPHRASES = [
  'Who employs Morgan these days?',
  "What's the best way of sending Morgan an email?",
  'Has Morgan made any software for hikers?',
  'What school did Morgan graduate from?',
  'Which coding languages is Morgan fluent in?',
];

function summary(samples: readonly number[]) {
  const round = (value: number) => Math.round(value * 10) / 10;
  return { p50: round(percentile(samples, 50)), p95: round(percentile(samples, 95)) };
}

function record(name: string, value: unknown) {
  const description = JSON.stringify(value);
  test.info().annotations.push({ type: name, description });
  console.log(`[${test.info().project.name}] ${name}: ${description}`);
}

/** Asks each question `rounds` times after one unmeasured round, and returns the timings. */
async function warmTimings(page: Page, questions: readonly string[], rounds: number) {
  for (const question of questions) await timedAsk(page, question);
  const samples: number[] = [];
  for (let round = 0; round < rounds; round++) {
    for (const question of questions) samples.push((await timedAsk(page, question)).ms);
    // Keep the transcript short, as a visitor's would be.
    await page.getByRole('button', { name: 'Clear conversation' }).click();
  }
  return samples;
}

test('keyword answers', async ({ page }) => {
  await page.route('**/assistant/model/**', (route) => route.fulfill({ status: 404 }));
  const start = Date.now();
  await page.goto('./');
  await expect(questionBox(page)).toBeEnabled();
  const cold = await timedAsk(page, 'Where does Morgan work?');
  const ready = Date.now() - start;
  const warm = await warmTimings(page, KEYWORD_QUESTIONS, 3);

  record('keyword', {
    pageToFirstAnswerMs: ready,
    firstAnswerMs: Math.round(cold.ms),
    warmMs: summary(warm),
    samples: warm.length,
  });
  expect(percentile(warm, 95)).toBeLessThan(500);
});

test('semantic loading and answers', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./');
  // Record the longest gap between animation frames while the model loads: the page must stay
  // responsive, because the model runs in a worker.
  await page.evaluate(() => {
    const state = { longest: 0, running: true };
    (window as unknown as { frames: typeof state }).frames = state;
    let last = performance.now();
    const tick = (now: number) => {
      state.longest = Math.max(state.longest, now - last);
      last = now;
      if (state.running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const loadStart = Date.now();
  await questionBox(page).focus();
  await expect
    .poll(
      () =>
        page.evaluate(() => document.querySelector('portfolio-assistant')?.semantic?.status.state),
      { timeout: 120_000, intervals: [50] },
    )
    .toBe('ready');
  const modelReadyMs = Date.now() - loadStart;
  const longestFrameMs = await page.evaluate(() => {
    const state = (window as unknown as { frames: { longest: number; running: boolean } }).frames;
    state.running = false;
    return Math.round(state.longest);
  });

  const first = await timedAsk(page, 'Who employs Morgan these days?');
  expect(first.text).toContain('Northwind Sample Co.');
  const warm = await warmTimings(page, PARAPHRASES, 4);

  record('semantic', {
    modelReadyMs,
    longestFrameDuringLoadMs: longestFrameMs,
    firstSemanticAnswerMs: Math.round(first.ms),
    warmMs: summary(warm),
    samples: warm.length,
  });
  expect(percentile(warm, 95)).toBeLessThan(3_000);
});
