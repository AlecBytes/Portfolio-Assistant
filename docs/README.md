# Documentation index

**Status:** Initial MVP specification. These are intended requirements, not evidence of completed implementation. Start with the product document, then select only the documents applicable to your task.

| Document | Scope | Issues |
|---|---|---|
| [Product goals](product.md) | Vision, user stories, feature scope and non-goals | [#1](https://github.com/AlecBytes/Portfolio-Assistant/issues/1) |
| [Architecture](architecture.md) | Components, boundaries, data flow and public contracts | #2–#7 |
| [Knowledge base](knowledge-base.md) | Authoring, schema, validation and build CLI | #3 |
| [Retrieval and conversation](retrieval.md) | Lexical/hybrid search, confidence, follow-ups and answer behavior | #4, #6 |
| [Semantic search](semantic-search.md) | Model selection, embedding compiler, worker and asset loading | #5 |
| [Chat interface](chat-interface.md) | UI modes, states, theming and accessibility | #7 |
| [Privacy and security](privacy-security.md) | Runtime network boundary, public data, security controls | #5, #7, #8 |
| [Testing and evaluation](testing.md) | Tests, CI and beta quality gates | #8 |
| [Retrieval evaluation](evaluation.md) | Question sets, scoring, gates and results; [generated results](evaluation-results.md); [writing a held-out set](held-out-authoring.md) | #8 |
| [Browser support and performance](performance.md) | Supported browsers, CSP, asset size, model loading and measurements | #8 |
| [Development](development.md) | Repo layout, workflow, CI and documentation maintenance | #2 |
| [Distribution](distribution.md) | Demo, packaging, licensing, release process | #9, #10 |
| [Integration](integration.md) | Consumer setup and AlecBytes migration | [portfolio#24](https://github.com/AlecBytes/portfolio/issues/24) |
| [Architecture decisions](decisions/README.md) | Rationale and history of significant design choices | #1 onward |

[GitHub roadmap and task checklist](https://github.com/AlecBytes/Portfolio-Assistant/issues/1) is the implementation tracker.

## Maintenance
Keep a single authoritative spec per feature and link across files rather than copying requirements. Use relative Markdown links. Update relevant specs in the same PR as changes to public behavior. Mark proposed interfaces and unmeasured targets explicitly; replace them with verified details after implementation. Keep transient task checklists in issues. Record significant changes in an ADR with status and rationale; supersede old decisions rather than rewriting history.
