# Portfolio Assistant

A planned open-source, browser-only portfolio and résumé assistant. Visitors will be able to ask natural-language questions about a developer's professional background and receive answers grounded in owner-approved public content, without external inference APIs, API keys, or a chatbot backend.

**Status:** Early development. The package structure, build and tests are in place, but question answering and the chat interface are not implemented yet. The goals below describe the intended beta, not shipped features.

## Project goals

- Reusable across websites and frameworks.
- Fast lexical search with optional local semantic retrieval.
- Accurate, source-linked responses and safe abstention.
- No visitor question data sent over the network.
- Customizable chat interface and static-hosting compatibility.

## Entry points

| Import                                     | Contents                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `@alecbytes/portfolio-assistant`           | Headless core. No DOM, network or model access.                                   |
| `@alecbytes/portfolio-assistant/ui`        | Component class and `definePortfolioAssistant()`. Registers nothing on import.    |
| `@alecbytes/portfolio-assistant/ui/define` | Registers `<portfolio-assistant>` on import.                                      |
| `@alecbytes/portfolio-assistant/build`     | Build-time tools, Node only. Also available as the `portfolio-assistant` command. |

## Try the demo

Needs Node 24 (see [.nvmrc](.nvmrc)).

```sh
npm ci
npm run dev
```

The demo currently shows a placeholder component.

## Documentation

See [docs/README.md](docs/README.md) for the documentation index, [CONTRIBUTING.md](CONTRIBUTING.md) for setup and scripts, and [AGENTS.md](AGENTS.md) for coding-agent guidance. Implementation is tracked in [the MVP roadmap](https://github.com/AlecBytes/Portfolio-Assistant/issues/1).

Installation, live demo and release links will be added once verified.

## License

[MIT](LICENSE)
