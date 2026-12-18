# ADR 0011: Built-in portfolio vocabulary for paraphrases

Status: Approved by the owner on 2026-12-18, to be built in its own issue and PR (#19) before the independent held-out set is written. Not implemented yet; the implementing change records its design in its own ADR.

## Context
After [ADR 0009](0009-offer-a-choice.md), the remaining misses on the Casey regression set are mostly paraphrases that share no meaningful word with the entry: "Is Casey available for hire?" (entry: "open to remote or hybrid roles", keyword "hiring"), "Can Casey build user interfaces?" (keywords "frontend", "UI"), "Has Casey presented at any events?" (keywords "talk", "meetup"). Semantic search ranks the right entry first for most of them, but its lead is below the margin that keeps unsupported questions unanswered ([ADR 0010](0010-keep-minilm.md)).

The engine already maps a few technology names (`k8s` to `kubernetes`). It has no general vocabulary.

## Proposal
Add a small, fixed vocabulary of related words common to portfolios, used only by keyword matching: when a word of the question is not in the knowledge base, a related word that is counts as a match with reduced weight (0.8, as a corrected typo does). Groups such as: hire / hiring / available / availability; talk / presentation / presented / meetup / conference; interface / UI / frontend; site / website / web app; study / major / degree / school / college / university; certification / certificate / certified. The coverage gate, vetoes and choice rules apply unchanged.

## Risks
- **Overfitting.** Groups chosen by looking at the Casey failures will fix those questions and say little about others. The groups must be written from general portfolio vocabulary, and only the next held-out set can measure them.
- **New false matches.** "Does Casey speak at conferences?" and "What languages does Casey speak?" need different entries; "present" means both "current" and "presented". Every group widens what passes the coverage gate.
- **English only**, and a list to maintain in the package.

## Decision
Build it first, in #19, so that the independent held-out set measures it. Without it, paraphrase accuracy is unlikely to reach 85% with the current model. It must cover general portfolio and resume concepts with no person-specific mappings, live in its own tested module, and keep every gate.

## Alternatives
- **Owner-written aliases and keywords**, which already work exactly: ruled out as a way to pass the evaluation, but still the recommended content practice.
- **Lower the semantic margin**: breaks the zero-unsupported-answer gate ([ADR 0010](0010-keep-minilm.md)).
