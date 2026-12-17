import { css, html, LitElement } from 'lit';

/**
 * Placeholder shell for the chat component; the chat itself is issue #7.
 * Importing this class does not register an element.
 */
export class PortfolioAssistantElement extends LitElement {
  static override properties = {
    heading: { type: String },
  };

  static override styles = css`
    :host {
      display: block;
    }
  `;

  declare heading: string;

  constructor() {
    super();
    this.heading = 'Portfolio assistant';
  }

  override render() {
    return html`
      <section aria-labelledby="heading">
        <h2 id="heading">${this.heading}</h2>
        <p>The assistant is not available yet.</p>
      </section>
    `;
  }
}
