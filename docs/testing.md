# Testing and evaluation

**Implementation:** issue #8. Add focused tests as features land.

## Test layers
| Layer | Command | Where | Covers |
|---|---|---|---|
| Unit | `npm test` | [tests/unit](../tests/unit) | Validation and limits, normalization and technical tokens, ranking, ties, fusion, ambiguity, follow-ups and reset, grounded answers, safe links, UI text formatting, the semantic client with a fake worker, and the keyword-matching [evaluation](evaluation.md) gates |
| Model | `npm run test:model` | [tests/model](../tests/model) | The real pinned model in Node: build-time vectors, hybrid answers on the tuning questions, and the [evaluation](evaluation.md) gates in both modes |
| Package | `npm run verify:package` | [verify-package.js](../scripts/verify-package.js) | The packed package installed in an empty project: contents, entry points, types, CLI, and bundles that keep the core headless |
| Browser | `npm run test:e2e` | [tests/e2e](../tests/e2e) | See below |

`npm run check` runs everything except the browser tests, as CI's check job does. The model tests need `npm run build:lib` first; `check` builds before running them.

## Browser tests
Playwright runs every browser test in Chromium, Firefox and WebKit at desktop sizes, and a phone smoke test (tagged `@mobile`) with Pixel 7 and iPhone 15 settings. [Browser support](performance.md#supported-browsers) lists versions and differences found.

| File | Runs against | Covers |
|---|---|---|
| [demo.spec.ts](../tests/e2e/demo.spec.ts) | The production demo build, under `/Portfolio-Assistant/` | Keyboard use and focus order, source links, no-match, clarification, follow-ups, clear, the floating dialog, small screens, themes, reduced motion and axe accessibility scans |
| [semantic.spec.ts](../tests/e2e/semantic.spec.ts) | The demo build with the real model | Paraphrases, browser vectors matching build-time vectors, no question text in requests or storage, and keyword answers after a missing or changed model, a missing worker or mismatched vectors |
| [robustness.spec.ts](../tests/e2e/robustness.spec.ts) | The demo build | The network guard catching attempts from the page and workers, a strict Content Security Policy, browsers without WebAssembly or workers, a slow model download, disposal during loading, superseded queries, repeated opening, closing and clearing, markup in questions, and the phone smoke test |
| [component.spec.ts](../tests/e2e/component.spec.ts) | Pages in [tests/e2e/site](../tests/e2e/site), built from source | Plain HTML, React, loading, repeated submits, stale answers, errors, unsafe answer text and links, semantic progress and invalid knowledge |
| [consumer.spec.ts](../tests/e2e/consumer.spec.ts) | A site built from the packed package by [serve.js](../tests/e2e/consumer/serve.js), under `/apps/portfolio/` | The package's CLI, assets and semantic search in a consumer build, with its own knowledge base and base path |
| [performance.spec.ts](../tests/e2e/performance.spec.ts) | The demo build | Response times and responsiveness, recorded in [performance](performance.md) |

**Privacy checks.** Tests that load the assistant route every request through a guard ([helpers.ts](../tests/e2e/helpers.ts)) that blocks and records any request to another origin, from the page or a worker. They fail on attempts, not only on successful requests; a test checks that the guard catches them. The guard also records same-origin request URLs and bodies, which tests search for the question text, including a sentinel word. Tests check that nothing is left in local or session storage, cookies, IndexedDB or the Cache API. The strict Content Security Policy test fails on any violation report.

**Not covered:** real phones, real screen readers, Next.js and Angular builds, older browser versions, and memory use.

## Retrieval evaluation
[Evaluation](evaluation.md) describes the question sets, labels, scoring and gates; [results](evaluation-results.md) lists every metric and failure.

## Beta gates
| Metric | Target | Result |
|---|---|---|
| Correct answers, held-out answerable queries | ≥85%, lexical and hybrid | **Not measured**: no independent held-out set yet ([evaluation](evaluation.md#held-out-sets)). Casey regression set: 78.5% hybrid, 72.3% lexical |
| Safe clarification/abstention, unsupported or ambiguous | ≥95%, lexical and hybrid | **Not measured**, as above. Casey regression set: 98.0% in both modes |
| Invented factual blocks/unapproved links in test suite | 0 | 0 in every set and mode |
| Third-party assistant runtime requests attempted | 0 | 0 in every browser test |
| Visitor question data sent or persisted | 0 | 0 in every browser test |
| Model weights transfer | ≤35 MB target; report actual total assets separately | 22.97 MB; 38.81 MB of semantic assets, 18.14 MB with Brotli ([asset size](performance.md#asset-size)) |
| Warm lexical latency | <100 ms target | 3–13 ms p50 on the [reference machine](performance.md#measurements) |
| Warm semantic latency | <1 s target | 12–20 ms p50 on the [reference machine](performance.md#measurements) |

Performance targets are not universal guarantees. If targets are missed, document causes and alternatives; seek owner review rather than quietly reducing gates. Privacy and grounding are hard constraints.

## CI
On every pull request and push to main ([ci.yml](../.github/workflows/ci.yml)):

- **Check**, on Node 22.13.0, 24 and 26: clean `npm ci`, formatting, lint, type checks, unit tests, build, model tests with the pinned model, and the package check.
- **Browser tests:** builds, then runs the browser tests in all three engines, uploading Playwright's HTML report.

The model is cached between runs by the hash of its pinned definition and checked against pinned hashes when used. The browser tests' consumer site installs the packed package and `onnxruntime-web` with npm, so they need npm's registry or cache.

Report the commands run, their results, and any check skipped in each PR.
