# Portfolio Assistant

**[Try the interactive demo locally](#try-the-demo)** · [GitHub Pages setup](docs/distribution.md#demo)

A planned open-source, browser-only portfolio and résumé assistant. Visitors will be able to ask natural-language questions about a developer's professional background and receive answers grounded in owner-approved public content, without external inference APIs, API keys, or a chatbot backend.

**Status:** Early development. You can compile a knowledge base and answer questions from it with keyword search and, when the model has loaded, semantic search in the browser, including follow-up and compound questions, through a chat component or your own interface. The goals below describe the intended beta, not shipped features.

## Project goals

- Reusable across websites and frameworks.
- Fast lexical search with optional local semantic retrieval.
- Accurate, source-linked responses and safe abstention.
- No visitor question data sent over the network.
- Customizable chat interface and static-hosting compatibility.

## Entry points

| Import                                     | Contents                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `@alecbytes/portfolio-assistant`           | Headless core: question answering and knowledge base validation. No DOM, network or model access. |
| `@alecbytes/portfolio-assistant/semantic`  | Optional semantic search in a Web Worker, using model files served from your site. |
| `@alecbytes/portfolio-assistant/ui`        | Component class and `definePortfolioAssistant()`. Registers nothing on import.    |
| `@alecbytes/portfolio-assistant/ui/define` | Registers `<portfolio-assistant>` on import.                                      |
| `@alecbytes/portfolio-assistant/build`     | Knowledge base compiler, Node only. Also available as the `portfolio-assistant` command. |

## Try the demo

Needs Node 24 (see [.nvmrc](.nvmrc)).

```sh
npm ci
npm run build
npm run preview
```

The first build downloads the 23 MB embedding model once.

Open [the preview](http://localhost:4173/Portfolio-Assistant/) or use the address printed by Vite. Ask “What is Trail Log?” and then “Is it released?” Switch between inline and floating layouts and choose a theme. To add the assistant to your own site, follow the [installation walkthrough](docs/integration.md#install-on-a-vite-site). Use `npm run dev` after the build for live reload.

## Knowledge base

The assistant's answers come from a JSON file you write. Everything in it becomes public, so include only facts you would publish on your website. [docs/knowledge-base.md](docs/knowledge-base.md) describes the format and the commands that check and compile it.

To try the commands on the fictional sample from a clone of this repository:

```sh
npm run build:lib
node dist/build/cli.js validate examples/demo/knowledge-base.json
node dist/build/cli.js compile examples/demo/knowledge-base.json --out compiled
```

## Answering questions

```js
import { createAssistantEngine } from '@alecbytes/portfolio-assistant';

const engine = createAssistantEngine(knowledgeBase);
const result = await engine.query('Where does Morgan work?');
```

The result is an approved answer with its sources, a choice between similar entries, a fixed reply to greetings and requests for help, or `unknown` when nothing in the knowledge base answers the question. The engine remembers the conversation in memory, so "Is it released?" can follow a question about a project. [docs/retrieval.md](docs/retrieval.md) describes results, options and matching. [docs/semantic-search.md](docs/semantic-search.md) covers the optional semantic search, which finds paraphrases using a 23 MB model that browsers load from your own site.

## Chat component

```js
import '@alecbytes/portfolio-assistant/ui/define';

document.querySelector('portfolio-assistant').knowledge = knowledgeBase;
```

`<portfolio-assistant>` shows an inline chat or a floating button with a dialog, with themes, suggested questions and source links, and is usable by keyboard and screen reader. [docs/chat-interface.md](docs/chat-interface.md) lists its properties, events and CSS custom properties, and [docs/integration.md](docs/integration.md) has an [installation walkthrough for Vite sites](docs/integration.md#install-on-a-vite-site) and plain HTML and React setups.

## Quality
The beta accuracy targets have not been measured yet: they need an independently written held-out question set. On 114 regression questions about a fictional profile, the assistant answers 80% of answerable questions correctly with semantic search (77% with keyword matching only), and declines or offers a choice for 98% of unsupported or ambiguous questions. It answers none of the 40 questions with no approved answer, and shows only approved text and links. [docs/evaluation.md](docs/evaluation.md) explains the question sets and results.

Browser tests run in Chromium, Firefox and WebKit. They check that nothing goes to another server and that no question is stored. [docs/performance.md](docs/performance.md) lists supported browsers, asset sizes and measured response times.

## Documentation

See [docs/README.md](docs/README.md) for the documentation index, [CONTRIBUTING.md](CONTRIBUTING.md) for setup and scripts, and [AGENTS.md](AGENTS.md) for coding-agent guidance. Implementation is tracked in [the MVP roadmap](https://github.com/AlecBytes/Portfolio-Assistant/issues/1).

Installation, live demo and release links will be added once verified.

## License

[MIT](LICENSE)
