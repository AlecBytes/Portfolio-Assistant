# ADR 0007: Chat component: modal floating dialog, component-owned engine, semantic search on first interaction

Status: Accepted, pending owner review. Implemented in issue #7.

## Context
The [chat interface spec](../chat-interface.md) asks for inline and floating modes, proper dialog semantics if modal, lazy model loading on opening or the first question, no replacement of displayed answers, and a component that works in plain HTML and frameworks. Several choices were open: how the floating panel behaves, who creates the engine, when the 23 MB model starts loading, and how the component learns about loading progress.

## Decision
- **Floating mode is a native modal `<dialog>`** opened with `showModal()`. The browser provides the top layer, focus containment, an inert page and Escape. The component moves focus to the question box on opening and returns it to the launcher on closing. On narrow screens the dialog fills the screen, where a non-modal panel would cover the page anyway.
- **The component builds its engine from `knowledge`**, so a plain HTML page needs only data. An `engine` property accepts a host-created engine instead; the component then resets it but never disposes it. The component never fetches, so hosts choose URLs, caching and error handling.
- **Semantic search starts on the first interaction**: when a floating assistant opens or the question box gets focus, not on page load, and not only on the first question, which would make that question always keyword-only. Answers never wait for it.
- **The semantic retriever gained `subscribe(listener)`.** `onStatus` is a constructor option, and the host creates the retriever, so the component needs its own way to follow progress. Sources without `subscribe` still work, without a progress display.
- **Equal options do not reset.** Frameworks such as React pass a new options object on every render; comparing contents keeps the conversation.

## Consequences
The page behind an open floating assistant cannot be used until it closes; that matches a dialog and keeps focus handling simple. A visitor who only focuses the question box downloads the model. Removing the element from the page forgets the conversation, including when a framework moves it.

## Alternatives
- **Non-modal floating panel.** It must not trap focus, so it needs custom handling of Escape, focus return and overlap with page controls, and it still covers the page on phones.
- **Component fetches the knowledge from a URL attribute.** It is shorter for plain HTML, but it hides network requests and error handling inside the component; it could be added later.
- **Polling `status`.** It works with any source but wakes up the page while idle and lags behind changes.
