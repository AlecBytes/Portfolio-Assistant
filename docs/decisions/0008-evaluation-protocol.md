# ADR 0008: Held-out, regression and tuning question sets

Status: Accepted by the owner on 2026-12-18 (issue #8): improve the engine, keep the gates, and measure on a new, independently written held-out set.

## Context
The first held-out evaluation ([results history](../evaluation.md#history)) missed both accuracy gates. Improving the engine means studying those failures, after which the questions no longer measure accuracy on unseen content. Those questions were also written by the same agent that built the engine, so they were not independent, as issue #8 asks.

## Decision
- **Three kinds of set.** *Held-out* sets measure the engine; the beta gates apply in both modes. *Regression* sets may guide changes; results must not fall below recorded floors. *Tuning* sets are the questions the rules were first chosen with; only the hard gates apply.
- **Held-out sets are independent and used once.** Someone who has not read the engine's code, tests or retrieval docs writes the profile and the questions, following [held-out authoring](../evaluation.md#held-out-sets). The set is committed before the engine is run on it. Its first result is the official one. If the engine is then changed in response, the set becomes a regression set and a new held-out set is needed.
- **Gates are never lowered to pass.** The beta targets (≥85% correct, ≥95% not answered when unsupported or ambiguous) apply to held-out sets in lexical and hybrid mode. Grounding and zero unsupported answers are hard gates in every set and mode. Regression floors may only be raised.
- **The Casey set becomes a regression set.** It was renamed `casey-regression.json` and `casey-profile.json`, with its floors at the results it had when it was retired as held-out, raised as the engine improves.

## Consequences
Until an independent held-out set exists, the beta gates are not measured and issue #8 stays open. Each held-out set yields one trustworthy measurement, so engine changes should be batched before one is used. CI fails when a held-out set is added that the engine does not pass, which makes the owner's decision explicit rather than silent.

## Alternatives
- **Keep using the Casey set as held-out.** Its failures were studied to design the changes, so its results would overstate accuracy.
- **Cross-validation over one pooled set.** It reduces variance but still measures questions written with the engine's rules in mind.
