# Chat interface

**Implementation:** issue #7. The component is in `src/ui`. [ADR 0007](decisions/0007-chat-component.md) explains the main choices.

`<portfolio-assistant>` is a Lit Web Component with its styles in a Shadow DOM. It renders engine results and decides nothing about answers: every reply comes from the [engine](retrieval.md). Importing `@alecbytes/portfolio-assistant/ui` registers nothing. Call `definePortfolioAssistant(tagName?)`, or import `@alecbytes/portfolio-assistant/ui/define`, on the client only. Sites that want their own interface can use the headless engine instead.

## Setup
```js
import { createSemanticRetriever } from '@alecbytes/portfolio-assistant/semantic';
import '@alecbytes/portfolio-assistant/ui/define';

const assistant = document.querySelector('portfolio-assistant');
assistant.knowledge = await (await fetch('/assistant/knowledge.json')).json();
// Optional. Loads when the visitor opens the assistant or focuses the question box.
assistant.semantic = createSemanticRetriever({ knowledgeUrl: '/assistant/', modelUrl: '/assistant/model/' });
```
```html
<portfolio-assistant mode="floating" theme="system" launcher-label="Questions?"></portfolio-assistant>
```
The component answers as soon as it has `knowledge` or `engine`. It does not fetch anything itself. See [integration](integration.md) for React.

## Properties
| Property (attribute) | Type | Default | Meaning |
|---|---|---|---|
| `knowledge` | object | — | Knowledge base data, validated by the component, which builds its own engine from it |
| `engine` | `AssistantEngine` | — | A ready engine to use instead. The component resets it on clear and removal, and never disposes it |
| `semantic` | `AssistantSemanticSource` | — | Semantic search, such as `createSemanticRetriever()`. `load()` and `subscribe()` are optional. Never disposed by the component |
| `engineOptions` | `AssistantEngineOptions` | `{}` | [Engine options](retrieval.md#options) other than `semantic`. A new object with equal contents changes nothing |
| `heading` (`heading`) | string | "Ask about {subject}", or "Portfolio assistant" | Title |
| `subject` (`subject`) | string | Knowledge base display name | Who the assistant is about; used in default text |
| `intro` (`intro`) | string | Short welcome | Welcome text above the conversation |
| `suggestions` (`suggestions`, JSON) | string[] | Knowledge base `suggestedQuestions` | Questions offered before the first question |
| `placeholder` (`placeholder`) | string | "Ask about {subject}…" | Placeholder in the question box |
| `avatar` (`avatar`) | string | — | Image beside the title: a same-site URL or an image `data:` URL. Other URLs are ignored, so no third-party request is made |
| `theme` (`theme`) | `light` \| `dark` \| `system` | `system` | Colors; `system` follows `prefers-color-scheme` |
| `mode` (`mode`) | `inline` \| `floating` | `inline` | `inline` fills its container; `floating` is a launcher button that opens a dialog |
| `open` (`open`) | boolean | `false` | Whether a floating assistant is open |
| `launcherLabel` (`launcher-label`) | string | The heading | Text of the floating launcher |

Methods: `show()` and `close()` open and close a floating assistant. `clear()` forgets the conversation in the transcript and the engine.

Events, all bubbling and composed: `assistant-open` and `assistant-close` when a floating assistant opens or closes, and `assistant-error` with `detail.error` when the knowledge base is invalid (the validation issues) or the engine options are out of range. No event carries question text.

## Behavior
- **Answers.** Approved blocks appear as plain text, with a title per block when there are several, and the sources as links. Clauses of a compound question without an answer are listed. A clarification offers the candidate titles as buttons; choosing one asks about it. `unknown` results say there is no approved answer, not that the answer is no. Suggestions from the latest reply appear below the conversation.
- **Asking.** Enter or Send submits. While an answer is pending, "Looking that up…" shows, Send is marked disabled, and further submits are ignored, leaving the text in the box. The engine bounds the wait for semantic search; the component also gives up after 30 seconds (longer if `semanticWaitMs` is longer) and shows an error.
- **Semantic search.** Started once, when a floating assistant opens or the question box gets focus. Answers never wait for it to load. The status line shows loading progress, and "Using keyword matching only." if it fails. A displayed answer is never replaced when the model becomes ready.
- **Lifetime.** Closing a floating assistant, or switching modes, keeps the conversation. Clearing, removing the element from the page, or changing `knowledge`, `engine`, `semantic` or `engineOptions` forgets it; an answer still pending then is dropped. The transcript keeps the latest 100 turns. Nothing is stored.
- **Errors.** Invalid knowledge shows "The assistant is unavailable right now." without a question box and fires `assistant-error`. A failed query shows a generic error that does not repeat the question; the next question works normally.

## Customization
Set these CSS custom properties on the element. Each overrides its default in every theme; scope them with a selector such as `portfolio-assistant[theme='dark']` to change one theme only.

| Property | Light default | Dark default |
|---|---|---|
| `--pa-color-background` | `#ffffff` | `#15181c` |
| `--pa-color-surface` (replies) | `#f2f4f7` | `#232830` |
| `--pa-color-text` | `#1b1f24` | `#e8edf2` |
| `--pa-color-muted` | `#555e69` | `#a3adb8` |
| `--pa-color-border` | `#c9d0d8` | `#444c56` |
| `--pa-color-accent` (questions, Send, launcher) | `#0b5cad` | `#2f6fb5` |
| `--pa-color-on-accent` | `#ffffff` | `#ffffff` |
| `--pa-color-link` | `#0b5cad` | `#8cc4ff` |
| `--pa-color-focus` | `#0b5cad` | `#8cc4ff` |
| `--pa-color-error` | `#b42318` | `#ff9b8f` |

Other properties: `--pa-font-family` (default: inherited), `--pa-font-size` (`1rem`), `--pa-radius` (`0.75rem`), `--pa-spacing` (`1rem`), `--pa-inline-height` (`32rem`), `--pa-panel-width` (`24rem`), `--pa-panel-height` (`36rem`), `--pa-launcher-offset` (`1.25rem`), `--pa-launcher-z-index` (`1000`) and `--pa-avatar-size` (`2rem`). The default colors meet WCAG AA contrast; check your own. No fonts or other assets are loaded.

## Layout
Inline mode fills the container's width at `--pa-inline-height`, and its transcript scrolls inside it. Floating mode takes no space in the page: a fixed launcher sits in the bottom corner, and the dialog opens above it, up to `--pa-panel-width` by `--pa-panel-height`. At 32rem wide or less, the dialog fills the screen. The component scrolls only its own transcript and focuses with `preventScroll`, so the page never moves.

## Accessibility
- Inline mode is a region named by the heading; it never traps focus. Floating mode opens a native modal `<dialog>` named by the heading: focus moves to the question box, stays in the dialog, Escape or Close closes it, and focus returns to the launcher. The launcher has `aria-haspopup="dialog"` and `aria-expanded`.
- The question box has a label. Buttons and links have accessible names; source links say they open in a new tab. The transcript is a focusable, scrollable `log` region, so new turns are announced politely and it can be scrolled by keyboard. Status changes (clearing, semantic search becoming ready or unavailable) are announced once through a separate status region; loading progress is not announced.
- Focus is visible on every control. The opening animation is off with `prefers-reduced-motion`. Borders remain in forced-colors mode. Error replies have a border as well as color.

## Security
Questions and approved content are rendered as text through Lit templates, never as HTML. Source links are shown only for HTTPS URLs or HTTP on the page's own origin, without credentials; anything else is shown as plain text. Links open in a new tab with `rel="noopener noreferrer"` and no referrer. Questions appear in no URL, request, event, log or storage. See [privacy](privacy-security.md).

## Tests
`tests/e2e/demo.spec.ts` covers the demo at desktop and mobile widths: keyboard use, focus, the dialog, themes, custom properties, reduced motion and axe scans in both themes and modes. `tests/e2e/component.spec.ts` uses the pages in `tests/e2e/site` for a plain HTML page, a React page, and states that need a controlled engine: pending, repeated submits, stale answers after clearing, errors, unsafe content and links, semantic loading and fallback, and invalid knowledge. `tests/e2e/semantic.spec.ts` checks that no question text reaches the network or storage. They run in Chromium, Firefox and WebKit; see [browser support](performance.md#supported-browsers).
