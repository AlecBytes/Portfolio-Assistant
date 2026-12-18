# Testing and evaluation

**Implementation:** issue #8; add focused tests as features land.

## Test layers
- Unit (Vitest): schema/limits, normalization/technical tokens, candidate ordering, tie-breaks, fusion, confidence/ambiguity, follow-ups/reset, grounded block assembly and safe links.
- Build tests: deterministic records, changed content hash, vector metadata/shape consistency, missing or mismatched index, package entry points and asset paths.
- Browser (Playwright): Chromium/Firefox/WebKit smoke tests (Chromium only so far; [chat interface](chat-interface.md#tests) lists what is covered); desktop/mobile, keyboard, accessible names/status, light/dark, repeated submits, slow/missing assets, worker failure/cancellation, reset/dispose and non-root static deployment. Real model smoke uses pinned assets; mock unit tests cannot establish inference compatibility.
- Privacy: production build, deny/record third-party attempts (not only successful traffic); inspect network for sentinel query text and storage for conversation persistence; test XSS and unsafe URLs.
- Consumer: install packed package in clean minimal app and verify build, UI, same-origin assets and fallback; test Next.js client integration separately.

## Retrieval evaluation
Create at least 100 independently authored fictional-profile queries spanning exact, paraphrase, typo, technical tokens, compound, ambiguous, follow-up, negative/out-of-scope and adversarial close-but-wrong cases. Label acceptable answer IDs or expected clarify/unknown, source requirements and multi-turn context. Split tuning vs held-out queries; don't tune on held-out results. Count compound/multi-turn outcomes consistently and document scoring. Report top-1/top-k retrieval, answer accuracy/coverage, abstention precision/recall and unsupported answer rate separately for lexical and hybrid. Include sample sizes and representative failures.

## Proposed beta gates (not measured)
| Metric | Target |
|---|---|
| Correct answers, held-out answerable queries | >=85% |
| Safe clarification/abstention, unsupported or ambiguous | >=95% |
| Invented factual blocks/unapproved links in test suite | 0 |
| Third-party assistant runtime requests attempted | 0 |
| Visitor question data sent or persisted | 0 |
| Model weights transfer | <=35 MB target; report actual total assets separately |
| Warm lexical latency | <100 ms target |
| Warm semantic latency | <1 s target |

Measure cold transfer/init time, warm response latency and responsiveness on documented browser/device/network and report percentiles where practical. Performance targets are not universal guarantees. If targets are missed, document causes and alternatives; seek owner review rather than quietly reducing gates. Privacy and grounding are hard constraints.

## CI and reporting
On PR: clean lockfile install, lint, typecheck, unit tests and build, browser tests and package smoke as configured. Document exact reproducible commands, runtime versions, test data and any skipped checks. Report results in PR and update this document or link verified evaluation report.
