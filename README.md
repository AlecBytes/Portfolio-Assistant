# Portfolio Assistant

[![CI](https://github.com/AlecBytes/Portfolio-Assistant/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AlecBytes/Portfolio-Assistant/actions/workflows/ci.yml?query=branch%3Amain)

Portfolio Assistant is an open-source chat component that answers visitors' questions about your professional background from content you approve, entirely in their browser.

### **[▶ Try the live demo](https://alecbytes.github.io/Portfolio-Assistant/)**

Ask about Morgan Example, a fictional software engineer. Start with “What is Trail Log?”, then “Is it released?”

**Status: pre-beta.** The features below work today. The package is not on npm yet, and its accuracy has not been [independently evaluated](#limitations).

[![The live demo: a visitor asks “What is Trail Log?” and the chat answers that it is Morgan's unreleased desktop app for recording hikes, with a link to the source. Controls beside the chat switch the layout and theme.](docs/images/demo.png)](https://alecbytes.github.io/Portfolio-Assistant/)

## What it does

Add it to a portfolio or résumé site so that recruiters and other visitors can ask about your experience, education, skills and projects in their own words.

- **Approved answers with links.** Replies show the text you wrote, unchanged, with the sources you chose. Nothing is generated.
- **Asks or declines instead of guessing.** It offers a choice when several entries fit, and says so when it has no approved answer.
- **Follow-up questions.** “Is it released?” works after a question about a project. The conversation is kept in memory only.
- **Private.** Questions stay in the visitor's browser. There is no AI service, API key, chatbot backend or tracking.
- **Fits your site.** Embed the chat in a page or open it from a floating button. Choose a light, dark or system theme and [customize](docs/chat-interface.md#customization) colors, type and spacing with CSS properties.
- **Usable by keyboard,** with visible focus, labeled controls and announced replies.
- **Works with your stack.** Use the `<portfolio-assistant>` Web Component, or build your own interface on the headless API.

## How it works

You write a JSON file of approved entries. A command validates and compiles it, and can also prepare it for semantic search. Your site serves the resulting static files, and everything else happens in the browser.

```mermaid
flowchart TD
  subgraph build["Build time, on your computer"]
    json["Your approved JSON"] --> compile["Validate and compile"]
    compile --> knowledge["Knowledge file"]
    compile -. optional .-> vectors["Embeddings"]
  end
  subgraph browser["In the visitor's browser"]
    question["Question and recent context"] --> lexical["MiniSearch keyword search<br/>available immediately"]
    question -. once loaded .-> semantic["Semantic search in a Web Worker<br/>optional local model"]
    lexical --> rank["Hybrid ranking"]
    semantic -.-> rank
    rank --> answer["Approved answer<br/>with sources"]
    rank --> clarify["Offer a choice"]
    rank --> decline["Decline"]
  end
  knowledge --> lexical
  vectors -.-> semantic
```

Keyword matches take priority. Semantic search helps with paraphrases that share few words with your content, such as “Who employs Morgan these days?” [Retrieval](docs/retrieval.md) explains the rules.

## Technology

| Part | Built with |
| --- | --- |
| Engine and build command | TypeScript |
| Chat component | [Lit](https://lit.dev) Web Component |
| Keyword search | [MiniSearch](https://github.com/lucaong/minisearch) |
| Semantic search | [all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), an 8-bit quantized embedding model, run by [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/) in a Web Worker |

- **Semantic search is a download.** The model weights are 23 MB. With the runtime, tokenizer and other files, the total is about 39 MB before compression. Loading starts when a visitor opens the floating chat, focuses the question box or asks a question.
- **Your site serves every file.** Browsers contact no model host or other third party.
- **Keyword search does not wait.** It answers while the model loads, and keeps working if the model is unavailable.
- **Local does not mean offline.** Questions are processed in the browser, but loading or reloading the page can still need a connection.

[Performance](docs/performance.md) has asset sizes, response times and supported browsers. [ADR 0005](docs/decisions/0005-onnx-runtime-without-transformers-js.md) explains the choice of runtime.

## Get started

The package is not on the npm registry. For now, you build a tarball from this repository and install that file in your site.

1. **Install it.** The [Vite walkthrough](docs/integration.md#install-on-a-vite-site) covers every step, from building the tarball to a working chat. There are also notes for [plain HTML and React](docs/integration.md#other-setups).
2. **Write your content.** [Knowledge base](docs/knowledge-base.md) describes the JSON format and how to start from a résumé. Everything in the file becomes public, so include only facts you would publish on your website.
3. **Add the chat:**

   ```html
   <portfolio-assistant mode="inline" theme="system"></portfolio-assistant>
   <script type="module">
     import '@alecbytes/portfolio-assistant/ui/define';

     const chat = document.querySelector('portfolio-assistant');
     chat.knowledge = await (await fetch('/assistant/knowledge.json')).json();
   </script>
   ```

   This uses keyword search. The walkthrough adds semantic search.

To build your own interface, use the engine directly:

```js
import { createAssistantEngine } from '@alecbytes/portfolio-assistant';

const engine = createAssistantEngine(knowledgeBase);
const result = await engine.query('Where does Morgan work?');
```

Reference: [chat component](docs/chat-interface.md) · [engine API](docs/retrieval.md#engine) · [semantic search](docs/semantic-search.md) · [package entry points](docs/integration.md#entry-points)

### Run the demo locally

With the Node version in [.nvmrc](.nvmrc):

```sh
npm ci
npm run build
npm run preview
```

Open <http://localhost:4173/Portfolio-Assistant/>, or the address Vite prints. The first build downloads the 23 MB model once. [CONTRIBUTING.md](CONTRIBUTING.md) covers live reload, tests and other scripts.

## Limitations

- **It knows only what you write.** It finds approved entries; it does not reason about them or answer general questions. Some questions your content covers will still get a choice or no answer.
- **Accuracy on new content is unproven.** The beta targets must be met on an independently written question set, which does not exist yet. [Evaluation](docs/evaluation.md) has the method and the results so far.
- **English only.**
- **Not tested on real phones or with real screen readers.** Automated tests run in Chromium, Firefox and WebKit, including emulated phones and accessibility scans.

## Documentation and contributing

The [documentation index](docs/README.md) lists every guide, specification and design decision. To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md); coding agents should also read [AGENTS.md](AGENTS.md). The [roadmap](https://github.com/AlecBytes/Portfolio-Assistant/issues/1) tracks progress toward the beta.

## License

[MIT](LICENSE) for this project's code. Dependencies and the embedding model have their own licenses; the model is Apache-2.0.
