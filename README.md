# Portfolio Assistant

A reusable assistant for portfolio and resume sites. It will answer visitors' questions from content the site owner has approved, entirely in the visitor's browser: no API keys, no backend, no third-party requests.

**Status: early development.** The package structure, build and tests are in place. Question answering and the chat interface are not implemented yet, and nothing is published to npm. See the [roadmap](https://github.com/AlecBytes/Portfolio-Assistant/issues/1).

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

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and scripts, and [docs/architecture.md](docs/architecture.md) for the design.

## License

[MIT](LICENSE)
