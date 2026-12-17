# Chat interface

**Implementation:** issue #7.

## Component
Provide an explicitly registered Lit Web Component (proposed tag: portfolio-assistant) with typed config and events, isolated Shadow DOM styles, and framework-independent core. Inline and floating launcher modes. No hardcoded portfolio owner, theme or framework. Do not register custom elements from core imports.

## Interaction
- Welcome message, optional suggested questions and labeled input/send.
- Show visitor messages and grounded responses with labeled source links; allow follow-up prompts and clear/reset.
- Opening starts lexical-first experience; semantic initialization may show a small nonblocking progress state. No long mandatory loading screen.
- Show understandable unknown/clarify/error/lexical-only states. Never leave an indefinite “Thinking” indicator or replace already displayed answers when semantic becomes ready.
- Handle repeat submissions, stale async results, close/reopen, reset and disposal; document whether close preserves in-memory session (proposed yes until reset/unmount).
- Inline layout fits container; floating layout must not obscure key site controls or cause scroll/layout disruption. Adapt to small screens.

## Customization
Expose title, welcome text, profile name, suggested questions, theme (light/dark/system), optional avatar, launcher mode and CSS custom properties for colors, dimensions, typography and spacing. Exact public config and tokens to be documented after implementation. No external fonts or implicit tracking. Host assets locally.

## Accessibility
Semantic controls and accessible names, visible focus, keyboard submit, logical tab order, screen reader announcements for new answers/status (avoid repeat flooding), contrast, reduced-motion support. If modal, use proper dialog semantics, focus trapping, Escape and focus return; inline/nonmodal must not trap focus. Keep source links keyboard accessible. Avoid relying solely on color to convey state. Test mobile and desktop.

## Security
Render question and approved content as text, not raw HTML. Validate URL schemes and protect external new-tab navigation. No query text in telemetry, error reporting, logs or URL parameters. See [privacy](privacy-security.md).
