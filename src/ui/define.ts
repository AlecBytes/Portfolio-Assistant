// Side-effect entry point: importing it registers <portfolio-assistant>.
import type { PortfolioAssistantElement } from './element.js';
import { definePortfolioAssistant } from './register.js';

definePortfolioAssistant();

declare global {
  interface HTMLElementTagNameMap {
    'portfolio-assistant': PortfolioAssistantElement;
  }
}
