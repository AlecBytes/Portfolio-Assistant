import { css } from 'lit';

// Each public --pa-* property overrides one default in every theme. Internal --_* properties hold
// the value in use, so a theme only changes defaults.
const light = css`
  color-scheme: light;
  --_background: var(--pa-color-background, #ffffff);
  --_surface: var(--pa-color-surface, #f2f4f7);
  --_text: var(--pa-color-text, #1b1f24);
  --_muted: var(--pa-color-muted, #555e69);
  --_border: var(--pa-color-border, #c9d0d8);
  --_accent: var(--pa-color-accent, #0b5cad);
  --_on-accent: var(--pa-color-on-accent, #ffffff);
  --_link: var(--pa-color-link, #0b5cad);
  --_focus: var(--pa-color-focus, #0b5cad);
  --_error: var(--pa-color-error, #b42318);
`;

const dark = css`
  color-scheme: dark;
  --_background: var(--pa-color-background, #15181c);
  --_surface: var(--pa-color-surface, #232830);
  --_text: var(--pa-color-text, #e8edf2);
  --_muted: var(--pa-color-muted, #a3adb8);
  --_border: var(--pa-color-border, #444c56);
  --_accent: var(--pa-color-accent, #2f6fb5);
  --_on-accent: var(--pa-color-on-accent, #ffffff);
  --_link: var(--pa-color-link, #8cc4ff);
  --_focus: var(--pa-color-focus, #8cc4ff);
  --_error: var(--pa-color-error, #ff9b8f);
`;

export const styles = css`
  :host {
    ${light}
    display: block;
    font-family: var(--pa-font-family, inherit);
    font-size: var(--pa-font-size, 1rem);
    line-height: 1.5;
    --_radius: var(--pa-radius, 0.75rem);
    --_space: var(--pa-spacing, 1rem);
    --_offset: var(--pa-launcher-offset, 1.25rem);
  }
  :host([theme='dark']) {
    ${dark}
  }
  @media (prefers-color-scheme: dark) {
    :host([theme='system']) {
      ${dark}
    }
  }
  :host([hidden]) {
    display: none;
  }
  /* A floating assistant takes no space in the page. */
  :host([mode='floating']) {
    display: block;
    block-size: 0;
  }

  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  .panel {
    display: flex;
    flex-direction: column;
    inline-size: 100%;
    block-size: var(--pa-inline-height, 32rem);
    max-block-size: 100%;
    overflow: hidden;
    color: var(--_text);
    background: var(--_background);
    border: 1px solid var(--_border);
    border-radius: var(--_radius);
  }

  dialog {
    position: fixed;
    inset: auto var(--_offset) var(--_offset) auto;
    margin: 0;
    padding: 0;
    inline-size: min(var(--pa-panel-width, 24rem), calc(100vw - 2 * var(--_offset)));
    block-size: min(var(--pa-panel-height, 36rem), calc(100dvh - 2 * var(--_offset)));
    max-inline-size: none;
    max-block-size: none;
    color: var(--_text);
    background: transparent;
    border: 0;
    overflow: visible;
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.25);
  }
  dialog .panel {
    block-size: 100%;
    box-shadow: 0 0.5rem 2rem rgb(0 0 0 / 0.25);
  }
  @media (max-width: 32rem) {
    dialog {
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
    }
    dialog .panel {
      border: 0;
      border-radius: 0;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    dialog[open] {
      animation: rise 150ms ease-out;
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(0.5rem);
    }
  }

  header {
    display: flex;
    align-items: center;
    gap: calc(var(--_space) / 2);
    padding: calc(var(--_space) * 0.75) var(--_space);
    border-block-end: 1px solid var(--_border);
  }
  header h2 {
    flex: 1;
    margin: 0;
    font-size: 1.05em;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .avatar {
    flex: none;
    inline-size: var(--pa-avatar-size, 2rem);
    block-size: var(--pa-avatar-size, 2rem);
    border-radius: 50%;
    object-fit: cover;
  }

  .transcript {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: calc(var(--_space) * 0.75);
    padding: var(--_space);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .intro {
    margin: 0;
    color: var(--_muted);
  }
  .turn {
    max-inline-size: 90%;
    padding: calc(var(--_space) * 0.5) calc(var(--_space) * 0.75);
    border-radius: var(--_radius);
    overflow-wrap: anywhere;
  }
  .text {
    white-space: pre-line;
  }
  .turn p {
    margin: 0;
  }
  .turn p + p,
  .turn .block + .block,
  .turn .note,
  .turn .sources,
  .turn .choices {
    margin-block-start: calc(var(--_space) * 0.5);
  }
  .visitor {
    align-self: flex-end;
    color: var(--_on-accent);
    background: var(--_accent);
  }
  .assistant,
  .pending {
    align-self: flex-start;
    background: var(--_surface);
  }
  .pending {
    color: var(--_muted);
  }
  .error {
    border-inline-start: 0.25rem solid var(--_error);
  }
  .block-title {
    font-weight: 600;
  }
  .note,
  .sources-label {
    color: var(--_muted);
    font-size: 0.9em;
  }
  .turn .sources-label + .sources {
    margin-block-start: 0;
  }
  .sources {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .sources li {
    display: inline;
  }
  .sources li:not(:last-child)::after {
    content: ' · ';
    color: var(--_muted);
  }
  a {
    color: var(--_link);
    text-underline-offset: 0.15em;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: calc(var(--_space) / 2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .suggestions {
    padding: 0 var(--_space) calc(var(--_space) / 2);
  }

  button,
  input {
    font: inherit;
    color: inherit;
  }
  button {
    cursor: pointer;
    border-radius: var(--_radius);
  }
  .chip {
    padding: 0.25em 0.75em;
    text-align: start;
    color: var(--_link);
    background: var(--_background);
    border: 1px solid var(--_border);
  }
  .chip:hover {
    border-color: var(--_link);
  }
  .icon-button {
    padding: 0.25em 0.6em;
    color: var(--_text);
    background: transparent;
    border: 1px solid var(--_border);
  }
  [aria-disabled='true'] {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .status {
    margin: 0;
    padding: 0 var(--_space);
    color: var(--_muted);
    font-size: 0.85em;
  }
  .status:empty {
    display: none;
  }

  form {
    display: flex;
    gap: calc(var(--_space) / 2);
    padding: calc(var(--_space) * 0.75) var(--_space);
    border-block-start: 1px solid var(--_border);
  }
  input {
    flex: 1;
    min-inline-size: 0;
    padding: 0.5em 0.75em;
    background: var(--_background);
    border: 1px solid var(--_border);
    border-radius: var(--_radius);
  }
  input::placeholder {
    color: var(--_muted);
    opacity: 1;
  }
  .send,
  .launcher {
    padding: 0.5em 1em;
    font-weight: 600;
    color: var(--_on-accent);
    background: var(--_accent);
    border: 1px solid transparent;
  }
  .launcher {
    position: fixed;
    inset: auto var(--_offset) var(--_offset) auto;
    z-index: var(--pa-launcher-z-index, 1000);
    border-radius: 999px;
    box-shadow: 0 0.25rem 1rem rgb(0 0 0 / 0.2);
  }

  :focus-visible {
    outline: 3px solid var(--_focus);
    outline-offset: 2px;
  }
  .transcript:focus-visible,
  input:focus-visible {
    outline-offset: -1px;
  }

  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  @media (forced-colors: active) {
    .turn,
    .launcher,
    .send {
      border: 1px solid CanvasText;
    }
  }
`;
