import { PortfolioAssistantElement } from './element.js';

export const DEFAULT_TAG_NAME = 'portfolio-assistant';

/** Registers the element. Does nothing if the tag name is already taken. */
export function definePortfolioAssistant(tagName: string = DEFAULT_TAG_NAME): void {
  if (customElements.get(tagName)) return;
  // A constructor can only be registered once, so each tag name gets its own subclass.
  customElements.define(tagName, class extends PortfolioAssistantElement {});
}
