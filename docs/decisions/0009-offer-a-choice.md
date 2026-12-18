# ADR 0009: Offer a choice when the evidence points to several entries

Status: Proposed, pending owner approval. Implemented on branch `issue-8-retrieval-improvements`. Amends [ADR 0006](0006-lexical-first-hybrid-answers.md): semantic similarity may now turn a lexical answer into a choice, never into a different answer.

## Context
On the first held-out set, 5 of 8 ambiguous questions were answered with one entry, and one answerable question got the wrong entry ([evaluation](../evaluation.md#history)). The causes:

- "Where has Casey worked?": "work" is the question's only meaningful word, and it is generic, so three entries matched equally well by words; the highest MiniSearch score picked the work preferences entry.
- "Tell me about Casey's education": the question names a category with two entries, and keyword boosts favored one.
- "Has it been released?" with nothing earlier: "it" could be either project that mentions a release.
- "Does Casey know Go?": the semantic tie-break read "Go" as a verb and picked a job entry over the skills entry.
- "What languages does Casey know?": words slightly favored programming languages; similarity clearly favored spoken languages.

## Decision
In this order, before the rules of ADR 0006:

1. **Exact questions** that are the title or alias of several entries offer those entries.
2. **"It" with nothing to refer to**, when several entries pass the coverage gate, offers them.
3. **A question about a category**, where every meaningful word is generic or names a category with several entries, offers that category's entries.
4. **Generic words alone** ("work", "project", "languages") do not single out one of several matching entries. Semantic search may answer if decisive and it agrees with the best lexical match; if it decisively prefers another matching entry, both are offered. Otherwise the rule below, or a choice among the matches.
5. **Close semantic candidates in one category.** When semantic search alone would answer but is not decisive, and the two most similar entries (at least `minSimilarity`, within `similarityMargin`) share a category, that category's entries are offered: "Who is Casey's employer right now?" offers the three jobs.
6. **Knowing or using something.** For "Does Casey know/use/work with X?", if a lexical tie includes exactly one entry in a `skills` (or `skill`) category, it answers, without semantic tie-breaking.
7. **Close runner-up that similarity prefers.** If a lexical runner-up scores at least 85% of the best entry and semantic similarity prefers it by at least `similarityMargin`, both are offered. Not for rule 6 questions answered by a skills entry.

All other rules, thresholds and vetoes are unchanged.

## Consequences
On the Casey regression set, hybrid correct answers rose from 75.4% to 78.5%, wrong answers fell from 1 to 0, and questions not answered when unsupported or ambiguous rose from 89.8% to 98.0%; lexical mode went from 69.2% to 72.3% and from 89.8% to 98.0%. The demo tuning set and every hard gate are unchanged. These rules were designed by studying the Casey failures, so those numbers overstate the benefit; the independent held-out set will measure it.

Visitors see more choices: several job paraphrases that used to get "no approved answer" now offer the three jobs. Rule 6 relies on the `skills` category name, which [knowledge base](../knowledge-base.md) recommends but does not require; other names fall back to the earlier behavior. The word lists are English.

## Alternatives
- **Lower `ambiguityRatio`** to ask more often: it would also turn clear answers into choices across the board.
- **Lower `similarityMargin`**: measured with the model, 0.08 instead of 0.1 gains two correct answers but answers two unsupported questions, which breaks a hard gate ([ADR 0010](0010-keep-minilm.md)).
- **Category intent for every category name** (for example "contact" questions to the contact category): not needed by any observed failure, so not added.
