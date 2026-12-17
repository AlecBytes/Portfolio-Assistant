# Product goals and scope

## Vision
Make it easy for developers to add a useful, private, conversational résumé/portfolio assistant to a static or dynamic website without paying for inference or maintaining chatbot infrastructure. A visitor should learn about a person in a few interactions and be directed to authoritative portfolio content.

## Users
- Portfolio owners: supply and maintain approved public facts, configure appearance, build and deploy without secrets or a database.
- Recruiters and other visitors: ask natural-language questions about skills, experience, education and projects; get short trustworthy answers with relevant links.
- Developers: reuse the engine with their own UI, or embed the provided Web Component.

## MVP feature requirements
| Capability | Expected behavior |
|---|---|
| Public knowledge base | Owner-authored entries, alternate questions, topics, sources and optional prompts |
| Instant lexical retrieval | Useful answers before model load and without semantic support |
| Local semantic retrieval | Recognize paraphrases through browser-side embeddings |
| Hybrid ranking | Combine signals, prefer explicit entities, abstain on weak evidence |
| Conversation | Bounded in-memory context, simple follow-ups, clarification and reset |
| Grounding | Approved text blocks and real source links; no generated factual claims |
| Chat UI | Inline/floating modes, themes, suggestions, loading/fallback states, keyboard/mobile support |
| Static demo | Fictional profile, actual engine, locally served assets |
| Distribution | Framework-independent TypeScript package with headless core, Web Component and build CLI |
| Privacy | No third-party runtime requests or visitor-query transmission |

## Representative behavior
- “Where did this developer study?” and “What is their educational background?” should find the same relevant approved entry.
- After a specific project is discussed, “What stack does it use?” may resolve to that project if unambiguous.
- An unsupported skill or question about private data should get a clear limitation, not an inferred yes/no answer.
- A visitor without model support should still be able to search and use the chat.

## Principles
Accuracy over answer coverage; fast first interaction over model sophistication; separation of personal data from engine; usable with or without semantic model; English-first; privacy claims must match tests.

## Non-goals
Generative LLMs, general knowledge, multilingual guarantees, autonomous agents, live web crawling, runtime PDF ingestion, cloud/vector databases, accounts, admin UI, analytics or persistent chat histories. Full offline reload is not guaranteed; initial static asset delivery requires hosting. Optional local generative models are a separate future proposal.

## Success
Meet the beta gates in [testing](testing.md), document limitations, deliver a reusable demo and integration, and obtain owner approval before release or production migration. See [roadmap #1](https://github.com/AlecBytes/Portfolio-Assistant/issues/1).
