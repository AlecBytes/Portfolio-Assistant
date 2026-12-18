# ADR 0012: Portfolio vocabulary as concept tokens

Status: Accepted, pending owner review of the implementation. Implements the vocabulary [ADR 0011](0011-portfolio-vocabulary.md) proposed and the owner approved (issue #19).

## Context
Keyword matching needs every specific word of a question in an entry. Visitors often use other words for the same portfolio concept than the owner did: "available for hire" against "open to remote roles" with the keyword "hiring", or "UI" against "user interfaces". Semantic search catches some of these, but answers alone only when it is decisive, and not at all in keyword-only mode.

The owner set these requirements: general portfolio and resume concepts only, no person-specific mappings, a modular and independently testable design, and unchanged grounding, privacy and unsupported-answer gates.

## Decision
- **A fixed list of concepts** in [vocabulary.ts](../../src/core/retrieval/vocabulary.ts): 38 groups of words and phrases that mean the same thing in a portfolio. They cover work and roles, education and recognition, speaking and writing, contact and personal details, and common abbreviations (UI, ML, CI, IaC). It is plain data in its own module, with a small matcher, `Vocabulary`.
- **Equivalents only.** A group never joins kinds of the same thing: "bachelor" and "master", or "Python" and "Java", stay apart, so a question about one cannot be answered by an entry about the other. Words with a common second meaning in software portfolios ("recognition", "present", "license", "post", "live", "speak") are left out. No names of people, organizations, products or places.
- **Concept tokens.** At index time, each entry gets a token such as `@education` for every concept its title, aliases, keywords, category, entity ids or answer names, in a separate MiniSearch field. Phrases are matched within one text, so one cannot span a title and a keyword. In a question, a word or phrase from a group can then match an entry through the token.
- **Weaker than the owner's own word.** A match through a concept counts 0.8 of an exact match, as a corrected typo does, in both coverage and ranking. "Is Morgan hiring?" matches the entry with the keyword "hiring" fully; "Is Morgan available for hire?" matches it at 0.8.
- **The gates stay as they were.** The coverage gate still requires every specific word: "Did Morgan major in physics?" stays unanswered because "physics" is in no entry. A concept with a generic member ("job", "company") makes all its words generic. A match through a concept never marks a candidate `partial`, so the vocabulary adds keyword matches without adding reasons to set semantic search aside. A word the vocabulary knows is not reported as an unknown name when an entry names its concept.
- **Testable and switchable.** `new LexicalRetriever(knowledge, new Vocabulary([]))` turns it off; [vocabulary.test.ts](../../tests/unit/vocabulary.test.ts) checks the list's rules and the matching on a fictional profile.

## Consequences
| Question set | Keyword only, before → after | Hybrid, before → after |
|---|---|---|
| Casey regression, correct answers | 72.3% → 76.9% (50/65) | 78.5% → 80.0% (52/65) |
| Casey regression, not answered when unsupported or ambiguous | 98.0% → 98.0% | 98.0% → 98.0% |
| Demo tuning, correct answers | 78.0% → 86.4% (51/59) | 93.2% → 94.9% (56/59) |
| Unsupported answered, text not from an approved entry | 0, 0 | 0, 0 |

The regression floors were raised to these results. The list was written from general portfolio concepts, but by someone who knew the Casey failures, and several groups (availability, education, contact, user interface, infrastructure as code) cover them; the numbers above are therefore optimistic. Only the independent held-out set can measure the vocabulary.

The list is English and needs maintenance: a new group needs a test that a near miss still goes unanswered. The vocabulary module is 3.9 kB minified (1.6 kB gzip); matching it adds a negligible amount to query time.

## Alternatives
- **Expanding the question with the other members** before searching: simpler, but a match through a related word would count as much as the owner's own word, and phrases in entries ("user interface") would not be found from single words ("UI").
- **Mapping words to words** (like the technology synonyms in [text.ts](../../src/core/retrieval/text.ts)): cannot represent phrases or groups with more than two members without losing the weaker weight.
- **Lower the semantic margin** or **use a larger model**: rejected in [ADR 0010](0010-keep-minilm.md).
