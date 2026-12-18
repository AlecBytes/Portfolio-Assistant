# ADR 0010: Keep all-MiniLM-L6-v2 after comparing small embedding models

Status: Accepted by the owner on 2026-12-18. No code change.

## Context
Issue #8 asks whether other retrieval strategies or smaller embedding models could improve accuracy without much larger assets or latency. Most hybrid misses on the first held-out set were paraphrases where semantic search was not decisive.

## Measurements
`npm run compare:models` runs the current engine, with each model in place of the pinned one, on every question set (Casey regression and demo tuning: 124 answerable questions). Each model is used as its card describes: mean or CLS pooling, and query or passage prefixes. "Best" tunes `minSimilarity` and `similarityMargin` on these same questions without answering any unsupported question, so it is an optimistic ceiling. Query time is one embedding in Node on one thread, on the [reference machine](../performance.md#measurements), measured on 2026-12-18 with the engine of [ADR 0009](0009-offer-a-choice.md).

| Model | Weights (q8) | Query embedding, p50 | Default thresholds (0.55 / 0.1) | Best without unsupported answers |
|---|---|---|---|---|
| **all-MiniLM-L6-v2 (current)** | 23.0 MB | 5.4 ms | **106/124**, 0 unsupported | **106/124** |
| multi-qa-MiniLM-L6-cos-v1 | 23.0 MB | 4.6 ms | 103/124, 2 unsupported | 104/124 |
| paraphrase-MiniLM-L3-v2 | 17.5 MB | 2.3 ms | 104/124, 1 unsupported | 99/124 |
| snowflake-arctic-embed-xs | 23.0 MB | 7.0 ms | 100/124, 2 unsupported | 100/124 |
| all-MiniLM-L12-v2 | 34.0 MB | 8.6 ms | 103/124, 1 unsupported | 104/124 |
| bge-small-en-v1.5 | 34.0 MB | 14.4 ms | 103/124, 0 unsupported | 103/124 |
| gte-small | 34.0 MB | 9.5 ms | 93/124, 0 unsupported | 102/124 |
| e5-small-v2 | 34.0 MB | 11.2 ms | 93/124, 0 unsupported | 97/124 |
| snowflake-arctic-embed-s | 34.0 MB | 13.8 ms | 102/124, 1 unsupported | 102/124 |

With the current model, lowering the margin to 0.08 gains 2 correct answers and answers 2 unsupported questions; 0.05 gains 3 and answers 7. The thresholds are at the edge of the hard gate.

## Decision
Keep the pinned all-MiniLM-L6-v2 and the current thresholds. No candidate answers more questions correctly, even with thresholds tuned on the test questions; the 34 MB models are 50% larger and 2–3 times slower per question. The engine's decision rules, not the model, limit accuracy: semantic search answers alone only when it is decisive and the question has none of the vetoed features.

## Consequences
No asset, license or latency change. Paraphrase accuracy must come from other changes, such as [ADR 0011](0011-portfolio-vocabulary.md), or from owners' aliases.

## Alternatives not measured
- **Cross-encoder reranking** (for example ms-marco-MiniLM-L-6-v2): roughly another 23 MB and one model run per candidate entry, so several times the query latency. Its scores would still need a calibrated abstention rule.
- **More vectors per entry**, such as one per answer sentence: small size cost; may help long answers. Worth measuring on the next held-out set.
- **Questions generated at build time** by a generative model: the generated text would need the owner's review like any alias, and the issue rules out relying on added aliases.
- **Multilingual models**: larger, and the assistant is English only.

Licenses of the candidates were not reviewed, as none is adopted.
