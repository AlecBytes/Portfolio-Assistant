# ADR 0006: Lexical evidence decides; semantic similarity fills gaps

Status: Accepted, pending owner review. Implemented in issue #6. Thresholds are provisional until the evaluation in issue #8. Amended by [ADR 0009](0009-offer-a-choice.md) (proposed), which lets semantic similarity turn a lexical answer into a choice.

## Context
The engine combines keyword (lexical) and embedding (semantic) search. The two produce scores on different scales: MiniSearch relevance depends on the knowledge base, and cosine similarity on the model. The spec asks for rank fusion or calibrated normalization, explicit entities that outweigh misleading similarity, and abstention on weak evidence.

Measured with the pinned model on the sample knowledge base:

- True paraphrases scored 0.41–0.91 with their entry; unsupported questions such as "Does Morgan know Python?" (0.78 with the skills entry) or "What programming languages does Morgan not know?" (0.97) scored 0.59–0.97. No similarity threshold separates them.
- The lead of the best entry over the next is usually small for unsupported questions and larger for paraphrases, but not always.
- When semantic search disagrees with a lexical answer, the lexical answer was the labeled one, as in "What has Morgan built with C#?" (lexical: Trail Log; semantic: the skills entry).

## Decision
- An entry that passes the lexical coverage gate ([ADR 0004](0004-coverage-gated-lexical-answers.md)) answers, and semantic results cannot replace it. They may break a lexical tie.
- Semantic search alone answers only when no entry passes the gate, and only when decisive: similarity at least 0.55 and a lead of at least 0.1 over the next entry.
- Semantic results never change the outcome for questions that name an entity, name something unknown to the knowledge base, are negated, ask about private topics or opinions, or match an entry's curated words only in part.
- Candidate lists are ordered by reciprocal rank fusion (k = 60). Fused scores order candidates; they do not decide whether to answer.

## Consequences
Adding semantic search does not change any answer the lexical engine gives on the baseline, so lexical behavior stays predictable and testable without the model. Paraphrases with a clear best entry are answered; close calls abstain, so some true paraphrases ("What did Morgan major in?") still get no answer. The feature checks are English word lists and capitalization rules.

## Alternatives
- **Fused score threshold.** Rank fusion discards score magnitude, so a fused score cannot tell a clear winner from a near tie, and it would let a confident but wrong semantic match outvote a lexical answer.
- **Normalized score sum.** Normalizing each retriever per question makes the best entry 1 by construction, whatever its quality; normalizing across questions needs calibration data per knowledge base.
- **Similarity threshold alone.** Rejected by the measurements above.
