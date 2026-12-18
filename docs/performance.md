# Browser support and performance

**Implementation:** issue #8. Browser tests cover what is listed here; [testing](testing.md) describes them.

## Supported browsers
| | Keyword answers and chat | Semantic search |
|---|---|---|
| Current Chrome, Edge, Firefox and Safari | Yes | Yes |
| Browsers without WebAssembly (with SIMD) or module workers | Yes | No: the assistant says "Using keyword matching only." |
| Without JavaScript | No | No |

**Tested:** every browser test runs in Chromium 160, Firefox 162 and WebKit 27.2, the engines Playwright 1.66 ships, on desktop sizes. CI runs them on Linux; the measurements below are from Windows. A phone smoke test runs with Pixel 7 (Chromium) and iPhone 15 (WebKit) settings: screen size, touch and user agent. These are emulated, not real devices. Older browser versions, real Safari and Chrome on phones, and real screen readers are not tested.

**Requirements.** The chat component needs custom elements, shadow DOM and `<dialog>`. Semantic search also needs module Web Workers, WebAssembly with SIMD and `fetch`. Hash checks of downloaded files need a secure context (HTTPS or localhost). When a feature is missing, semantic search becomes `unavailable` and keyword answers continue; browser tests check this for a browser without WebAssembly and one without workers.

**Browser differences** found by the tests, none of which affects use:
- Firefox and WebKit, as Playwright runs them, skip links when tabbing, as Safari does by default. Visitors reach source links there with the browser's own setting for tabbing to links, such as Option-Tab in Safari.
- Tabbing past the last control of the floating dialog moves focus to the browser's own interface. When it comes back, Chromium and WebKit focus the dialog's first control and Firefox the question box. Focus never reaches the page behind the dialog.

**Content Security Policy.** A browser test runs the demo, including semantic search, under this policy in all three engines with no violations:

```
default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self';
style-src 'self' 'sha256-…'; img-src 'self' data:; base-uri 'none'; form-action 'none'
```
The hash allows the demo page's own inline style; the component's styles need no allowance. A site's policy needs at least `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self'` and `connect-src 'self'` for semantic search.

## Asset size
`npm run measure:assets` measures the demo build. gzip at level 9 and Brotli at quality 11, as a static host might serve them:

| Part | Size | gzip | Brotli |
|---|---|---|---|
| Page script (engine, chat component, semantic client) | 87.2 kB | 29.7 kB | 26.4 kB |
| Knowledge and manifest | 3.9 kB | 1.5 kB | 1.3 kB |
| Semantic vectors and index | 37.1 kB | 34.4 kB | 34.1 kB |
| Worker | 0.15 MB | 41.9 kB | 36.2 kB |
| Tokenizer | 0.71 MB | 0.21 MB | 0.15 MB |
| WebAssembly runtime | 14.85 MB | 3.83 MB | 2.45 MB |
| Model weights | 22.97 MB | 15.81 MB | 15.44 MB |
| **Keyword matching only** | **91.0 kB** | **31.3 kB** | **27.6 kB** |
| **With semantic search** | **38.81 MB** | **19.95 MB** | **18.14 MB** |

Measured on 2026-12-18. The page script grew by 7.1 kB (2.3 kB gzip) with the choice rules of [ADR 0009](decisions/0009-offer-a-choice.md) and the portfolio vocabulary of [ADR 0012](decisions/0012-portfolio-vocabulary-design.md); the vocabulary module is 3.9 kB minified, 1.6 kB gzip.

The knowledge and vectors grow with the knowledge base: about 1.5 kB per vector, one vector per distinct title, alias and answer. Model weights are within the 35 MB target in [testing](testing.md#proposed-beta-gates-not-measured).

## Model initialization
Nothing of the model loads until the visitor opens the floating assistant, focuses the question box or asks a question. The worker then downloads the files above, checks their sizes and hashes, and starts the runtime. Keyword answers do not wait: a browser test holds the model download and checks that an answer still appears within one second. Answers already shown are never replaced when the model becomes ready.

Files are fetched normally, so the browser's HTTP cache serves them on later visits when the host allows long caching. Nothing is stored by the assistant itself.

## Measurements
Measured on 2026-12-18 by `npx playwright test tests/e2e/performance.spec.ts --workers=1`, three runs per browser, against the production demo build served by `vite preview` on the same machine.

**Machine:** AMD Ryzen 7 5700X (8 cores, 16 threads), 32 GB memory, Windows 11, Node 22.13.0, headless browsers. **Network:** none; the files came from the same machine, so transfer time is not included.

| | Chromium 160 | Firefox 162 | WebKit 27.2 |
|---|---|---|---|
| Page load to first keyword answer | 120–260 ms | 350–390 ms | 150–220 ms |
| Keyword answer, warm, p50 / p95 | 13 / 14 ms | 3 / 5–6 ms | 8–9 / 11–32 ms |
| Model ready after first interaction | 0.95–1.01 s | 0.90–1.09 s | 1.19–1.38 s |
| Longest pause of the page while the model loads | 17 ms | 12–18 ms | 92–118 ms |
| First answer with semantic search | 42–55 ms | 22–26 ms | 36–44 ms |
| Answer with semantic search, warm, p50 / p95 | 13 / 25–27 ms | 12–13 / 13–14 ms | 16–20 / 25–39 ms |

Times run from submitting the question to the frame that shows the answer, measured in the page. They include waiting for that frame, which is most of Chromium's 13 ms. "Warm" means after one unmeasured round, over 30 keyword and 20 semantic answers per run. "Longest pause" is the longest gap between animation frames from the first interaction until the model is ready.

**Against the targets:** warm keyword answers (target under 100 ms) and warm semantic answers (target under 1 s) are met with a wide margin on this machine, in every browser.

**Over a network,** add the transfer of the semantic assets. Computed, not measured: 18.1 MB with Brotli takes about 3 s at 50 Mbit/s and about 15 s at 10 Mbit/s. Keyword answers are available meanwhile, after only the page script and knowledge (about 26 kB with Brotli).

**WebKit pauses the page** while the model loads, in every run: 92–118 ms in the runs above, and up to 270 ms in earlier runs on the same machine. Chromium and Firefox do not. The assistant's code on the page only handles about 40 progress messages during loading, so the pause is probably in WebKit itself, but its cause was not found. It was not measured in real Safari.

## Limits
- **Not guarantees.** These are results on one fast desktop with no network delay. Phones and older computers will be slower, especially while starting the model; this has not been measured.
- **Memory.** The worker holds the model and runtime, about 40 MB of files plus the runtime's working memory. Memory use has not been measured.
- **One question at a time.** The engine answers questions in order, and the worker runs one semantic query at a time; a newer query replaces one still waiting.
- **Large knowledge bases.** Measured with the six-entry demo. Keyword search and vector ranking grow with the number of entries; up to the 500-entry limit this has not been measured.

## Reproducing
```sh
npm run build                 # the demo and the library
npm run measure:assets        # the asset table
npx playwright test tests/e2e/performance.spec.ts --workers=1
```
The performance test prints one line per browser and adds the values to the report's annotations. Measure with `--workers=1`: in the full suite, tests run in parallel and share the processor while several load the model, and times are several times higher. Its limits (500 ms for keyword answers and 3 s for semantic answers, at p95) only catch answers that wait for something they should not; they are not the targets.
