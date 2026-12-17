# ADR 0004: Gate lexical answers on question coverage

Status: Accepted. Implemented in issue #4. Thresholds are provisional until the evaluation in issue #8.

## Context
The engine must abstain when a question is close to an entry but not answered by it, such as asking about Python when an entry covers other programming languages. MiniSearch scores rank entries within one question. They depend on the number and length of entries, so no fixed score separates a good match from a poor one across knowledge bases.

## Decision
- MiniSearch ranks entries and looks up near spellings.
- A separate measure, coverage, decides whether an entry may answer: the share of the question's meaningful words that the entry contains. The default minimum is 0.8.
- Words common to most portfolio questions, such as "experience" or "project", share a small weight. The name of a known entity counts as one word.
- Words that change the meaning, such as "not", "many", "long" and "other", count as meaningful. An entry that does not contain them usually fails the gate.
- Spelling correction is strict. In words of five to seven letters, a replaced letter is not accepted, because it usually makes a different word ("React", "reach"). "Java" never matches "JavaScript".
- The engine asks for clarification only when another entry scores at least 0.95 of the best.

## Consequences
Coverage has the same meaning for any knowledge base, so one default threshold is usable across consumers. Paraphrases that use other words than the entry are not answered until semantic search (#5) is added; owners can add aliases and keywords. The word lists and word endings are English only.

## Alternatives
A minimum MiniSearch score (varies with content); requiring every word to match (rejects harmless extra words and corrected spellings); always returning the best result (answers unsupported questions).
