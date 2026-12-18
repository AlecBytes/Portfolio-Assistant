# Architecture decision records

ADRs capture why consequential decisions were made. Feature specs describe what must happen; ADRs record rationale and alternatives. Each new ADR should include context, decision, alternatives/consequences and status (proposed, accepted, superseded). Do not retroactively rewrite an accepted decision; link a superseding ADR.

- [0001 – Browser-only hybrid retrieval](0001-browser-only-retrieval.md)
- [0002 – Framework-independent reusable package](0002-reusable-package.md)
- [0003 – Package scaffold and tooling](0003-scaffold-tooling.md)
- [0004 – Gate lexical answers on question coverage](0004-coverage-gated-lexical-answers.md)
- [0005 – Run the embedding model with ONNX Runtime Web directly](0005-onnx-runtime-without-transformers-js.md)
- [0006 – Lexical evidence decides; semantic similarity fills gaps](0006-lexical-first-hybrid-answers.md)
- [0007 – Chat component: modal floating dialog, component-owned engine, semantic search on first interaction](0007-chat-component.md)
- [0008 – Held-out, regression and tuning question sets](0008-evaluation-protocol.md)
- [0009 – Offer a choice when the evidence points to several entries](0009-offer-a-choice.md)
- [0010 – Keep all-MiniLM-L6-v2 after comparing small embedding models](0010-keep-minilm.md)
- [0011 – Built-in portfolio vocabulary for paraphrases](0011-portfolio-vocabulary.md)
- [0012 – Portfolio vocabulary as concept tokens](0012-portfolio-vocabulary-design.md)

These initial records reflect the roadmap; exact implementation choices remain subject to validation and owner review.
