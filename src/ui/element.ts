import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import {
  createAssistantEngine,
  MAX_QUESTION_LENGTH,
  validateKnowledgeBase,
  type AssistantEngine,
  type EngineOptions,
  type SemanticSource,
} from '../core/index.js';
import {
  announceSemantic,
  avatarUrl,
  describeSemantic,
  errorReply,
  replyFor,
  type AssistantTurn,
  type SemanticState,
  type SourceLink,
  type Turn,
} from './format.js';
import { styles } from './styles.js';

export type AssistantTheme = 'light' | 'dark' | 'system';
export type AssistantMode = 'inline' | 'floating';

/**
 * Semantic search for the component, such as the retriever from
 * `@alecbytes/portfolio-assistant/semantic`. `load` and `subscribe` are optional: without them the
 * model is not started early and progress is not shown.
 */
export interface AssistantSemanticSource extends SemanticSource {
  readonly status: SemanticState;
  load?: () => Promise<void>;
  subscribe?: (listener: (status: SemanticState) => void) => () => void;
}

/** Engine options the component passes on. `semantic` is set through its own property. */
export type AssistantEngineOptions = Omit<EngineOptions, 'semantic'>;

/** Turns kept in the transcript. Older turns are dropped. */
export const MAX_TRANSCRIPT_TURNS = 100;
/** Longest wait for an answer before the component shows an error. */
const QUERY_TIMEOUT_MS = 30_000;

/**
 * The chat component. Importing this class does not register an element: call
 * `definePortfolioAssistant()` or import `@alecbytes/portfolio-assistant/ui/define`.
 *
 * Give it `knowledge` (a knowledge base, validated by the component) or a ready `engine`. It answers
 * as soon as it has either; semantic search, if given, is started when the visitor first opens the
 * assistant or focuses the question box, and is used once ready.
 *
 * @fires assistant-open - A floating assistant opened.
 * @fires assistant-close - A floating assistant closed.
 * @fires assistant-error - The knowledge base or options are invalid. `detail.error` says why.
 */
export class PortfolioAssistantElement extends LitElement {
  static override properties = {
    heading: { type: String },
    intro: { type: String },
    subject: { type: String },
    placeholder: { type: String },
    launcherLabel: { type: String, attribute: 'launcher-label' },
    avatar: { type: String },
    suggestions: { type: Array },
    theme: { type: String, reflect: true },
    mode: { type: String, reflect: true },
    open: { type: Boolean, reflect: true },
    knowledge: { attribute: false },
    engine: { attribute: false },
    semantic: { attribute: false },
    engineOptions: { attribute: false },
    turns: { state: true },
    pending: { state: true },
    semanticStatus: { state: true },
    announcement: { state: true },
    setup: { state: true },
  };

  static override styles = styles;

  /** Title. Default: "Ask about" and the subject, or "Portfolio assistant". */
  declare heading: string;
  /** Welcome text above the conversation. */
  declare intro: string;
  /** Who the assistant is about. Default: the knowledge base's display name. */
  declare subject: string;
  /** Placeholder in the question box. */
  declare placeholder: string;
  /** Text of the floating launcher button. Default: the heading. */
  declare launcherLabel: string;
  /** Image beside the title: a same-site path or an image data URL. Other URLs are ignored. */
  declare avatar: string;
  /** Questions offered before the first question. Default: the knowledge base's. */
  declare suggestions: string[] | undefined;
  declare theme: AssistantTheme;
  /** `inline` fills its container; `floating` is a launcher button that opens a dialog. */
  declare mode: AssistantMode;
  /** Whether a floating assistant is open. */
  declare open: boolean;
  /** Knowledge base data, such as the parsed `knowledge.json`. */
  declare knowledge: unknown;
  /** An engine to use instead of one built from `knowledge`. The component never disposes it. */
  declare engine: AssistantEngine | undefined;
  /** Semantic search. The component never disposes it. */
  declare semantic: AssistantSemanticSource | undefined;
  declare engineOptions: AssistantEngineOptions;

  declare private turns: Turn[];
  declare private pending: boolean;
  declare private semanticStatus: SemanticState | undefined;
  declare private announcement: string;
  declare private setup: {
    state: 'waiting' | 'ready' | 'failed';
    subject: string;
    suggestions: string[];
  };

  private ownEngine: AssistantEngine | undefined;
  /** Changes whenever the conversation is cleared, so older answers are dropped. */
  private generation = 0;
  private nextId = 1;
  private unsubscribe: (() => void) | undefined;
  /** The semantic source this component has started loading. */
  private started: AssistantSemanticSource | undefined;

  constructor() {
    super();
    this.heading = '';
    this.intro = '';
    this.subject = '';
    this.placeholder = '';
    this.launcherLabel = '';
    this.avatar = '';
    this.suggestions = undefined;
    this.theme = 'system';
    this.mode = 'inline';
    this.open = false;
    this.knowledge = undefined;
    this.engine = undefined;
    this.semantic = undefined;
    this.engineOptions = {};
    this.turns = [];
    this.pending = false;
    this.semanticStatus = undefined;
    this.announcement = '';
    this.setup = { state: 'waiting', subject: '', suggestions: [] };
  }

  /** Opens a floating assistant. */
  show(): void {
    this.open = true;
  }

  /** Closes a floating assistant. The conversation is kept until cleared or removed from the page. */
  close(): void {
    this.open = false;
  }

  /** Forgets the conversation, in the transcript and in the engine. */
  clear(): void {
    this.forget();
    this.announce('Conversation cleared.');
    this.input?.focus({ preventScroll: true });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Reattached after removal: everything was released, so set up again.
    if (this.hasUpdated) {
      this.prepare();
      this.watchSemantic();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.forget();
    this.ownEngine?.dispose();
    this.ownEngine = undefined;
    this.started = undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    const sources = ['knowledge', 'engine', 'semantic'] as const;
    // Frameworks often pass a new but equal options object on each render: that changes nothing.
    const options =
      changed.has('engineOptions') &&
      !sameOptions(changed.get('engineOptions'), this.engineOptions);
    if (!this.hasUpdated || options || sources.some((name) => changed.has(name))) {
      if (this.hasUpdated) this.forget();
      this.prepare();
    }
    if (!this.hasUpdated || changed.has('semantic')) this.watchSemantic();
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('open') || changed.has('mode')) this.syncDialog();
    if (changed.has('open') && this.mode === 'floating' && changed.get('open') !== undefined) {
      this.dispatchEvent(
        new Event(this.open ? 'assistant-open' : 'assistant-close', {
          bubbles: true,
          composed: true,
        }),
      );
    }
    if (changed.has('turns')) this.scrollToLatest();
  }

  /** Scrolls the transcript only: scrolling an element into view could move the page. */
  private scrollToLatest(): void {
    const transcript = this.renderRoot.querySelector('.transcript');
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }

  override render(): TemplateResult {
    if (this.mode !== 'floating') {
      return html`<section class="panel" aria-labelledby="heading">
        ${this.renderPanel(false)}
      </section>`;
    }
    return html`
      <button
        class="launcher"
        type="button"
        aria-haspopup="dialog"
        aria-expanded=${String(this.open)}
        @click=${() => {
          this.show();
        }}
      >
        ${this.launcherLabel || this.headingText}
      </button>
      <dialog aria-labelledby="heading" @cancel=${this.onCancel} @close=${this.onDialogClosed}>
        <div class="panel">${this.renderPanel(true)}</div>
      </dialog>
    `;
  }

  private get headingText(): string {
    const subject = this.subjectText;
    return this.heading || (subject ? `Ask about ${subject}` : 'Portfolio assistant');
  }

  private get subjectText(): string {
    return this.subject || this.setup.subject;
  }

  private get activeEngine(): AssistantEngine | undefined {
    return this.engine ?? this.ownEngine;
  }

  private get input(): HTMLInputElement | null {
    return this.renderRoot.querySelector('input');
  }

  private renderPanel(floating: boolean): TemplateResult {
    const subject = this.subjectText;
    const avatar = avatarUrl(this.avatar);
    const failed = this.setup.state === 'failed';
    const busy = this.pending || !this.activeEngine;
    const intro =
      this.intro ||
      `Ask me about ${subject || 'this portfolio'}. I answer only from approved information, with links to sources.`;
    return html`
      <header>
        ${avatar ? html`<img class="avatar" src=${avatar} alt="" />` : nothing}
        <h2 id="heading">${this.headingText}</h2>
        <button
          type="button"
          class="icon-button"
          @click=${() => {
            this.clear();
          }}
        >
          Clear<span class="visually-hidden"> conversation</span>
        </button>
        ${
          floating
            ? html`<button
                type="button"
                class="icon-button"
                aria-label="Close"
                @click=${() => {
                  this.close();
                }}
              >
                <span aria-hidden="true">✕</span>
              </button>`
            : nothing
        }
      </header>
      <div class="transcript" role="log" aria-label="Conversation" tabindex="0">
        <p class="intro">${intro}</p>
        ${repeat(
          this.turns,
          (turn) => turn.id,
          (turn) => this.renderTurn(turn),
        )}
        ${
          failed
            ? html`<div class="turn assistant error">
                <p class="text">The assistant is unavailable right now.</p>
              </div>`
            : nothing
        }
      </div>
      ${this.renderChips('Suggested questions', this.currentSuggestions(), 'suggestions')}
      <p class="status">${this.statusText()}</p>
      <div class="visually-hidden" role="status">${this.announcement}</div>
      ${
        failed
          ? nothing
          : html`<form @submit=${this.onSubmit}>
              <label class="visually-hidden" for="question">Your question</label>
              <input
                id="question"
                name="question"
                autocomplete="off"
                enterkeyhint="send"
                maxlength=${MAX_QUESTION_LENGTH}
                placeholder=${this.placeholder || (subject ? `Ask about ${subject}…` : 'Ask a question…')}
                @focus=${this.startSemantic}
              />
              <button class="send" type="submit" aria-disabled=${String(busy)}>Send</button>
            </form>`
      }
    `;
  }

  private renderTurn(turn: Turn): TemplateResult {
    switch (turn.role) {
      case 'visitor':
        return html`<div class="turn visitor">
          <span class="visually-hidden">You: </span><span class="text">${turn.text}</span>
        </div>`;
      case 'pending':
        return html`<div class="turn pending">Looking that up…</div>`;
      case 'assistant':
        return this.renderReply(turn);
    }
  }

  private renderReply(turn: AssistantTurn): TemplateResult {
    const classes = `turn assistant${turn.kind === 'notice' && turn.tone === 'error' ? ' error' : ''}`;
    let body: TemplateResult;
    switch (turn.kind) {
      case 'answer': {
        const titled = turn.blocks.length > 1;
        body = html`
          ${turn.blocks.map(
            (block) =>
              html`<div class="block">
                ${titled ? html`<p class="block-title">${block.title}</p>` : nothing}
                <p class="text">${block.text}</p>
              </div>`,
          )}
          ${
            turn.unanswered.length
              ? html`<p class="note">
                  No approved answer for: ${turn.unanswered.map((part) => `“${part}”`).join(', ')}
                </p>`
              : nothing
          }
          ${
            turn.sources.length
              ? html`<p class="sources-label" id=${`sources-${String(turn.id)}`}>Sources</p>
                  <ul class="sources" aria-labelledby=${`sources-${String(turn.id)}`}>
                    ${turn.sources.map((source) => html`<li>${this.renderSource(source)}</li>`)}
                  </ul>`
              : nothing
          }
        `;
        break;
      }
      case 'clarify':
        body = html`<p class="text">${turn.text}</p>
          ${this.renderChips('Choices', turn.choices, 'choices')}`;
        break;
      case 'notice':
        body = html`<p class="text">${turn.text}</p>`;
    }
    return html`<div class=${classes}>
      <span class="visually-hidden">Assistant: </span>${body}
    </div>`;
  }

  private renderSource(source: SourceLink): TemplateResult {
    if (!source.href) return html`${source.label}`;
    return html`<a
      href=${source.href}
      target="_blank"
      rel="noopener noreferrer"
      referrerpolicy="no-referrer"
      >${source.label}<span class="visually-hidden"> (opens in a new tab)</span></a
    >`;
  }

  private renderChips(
    label: string,
    questions: string[],
    className: string,
  ): TemplateResult | typeof nothing {
    if (!questions.length) return nothing;
    return html`<div class=${className}>
      <ul class="chips" aria-label=${label}>
        ${questions.map(
          (question) =>
            html`<li>
              <button
                type="button"
                class="chip"
                aria-disabled=${String(this.pending)}
                @click=${() => {
                  this.input?.focus({ preventScroll: true });
                  void this.ask(question);
                }}
              >
                ${question}
              </button>
            </li>`,
        )}
      </ul>
    </div>`;
  }

  /** Suggestions after the latest reply, or the starting suggestions. */
  private currentSuggestions(): string[] {
    if (this.pending || this.setup.state === 'failed') return [];
    const last = this.turns.at(-1);
    if (last?.role === 'assistant') return last.suggestions;
    return this.suggestions ?? this.setup.suggestions;
  }

  private statusText(): string {
    if (this.setup.state === 'waiting' && !this.engine) return 'The assistant is getting ready.';
    return describeSemantic(this.semanticStatus);
  }

  private onSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    const input = this.input;
    if (!input || this.pending || !this.activeEngine || !input.value.trim()) return;
    const question = input.value;
    input.value = '';
    void this.ask(question);
  };

  private async ask(text: string): Promise<void> {
    const question = text.trim();
    const engine = this.activeEngine;
    if (!question || this.pending || !engine) return;
    this.startSemantic();
    const generation = this.generation;
    this.pending = true;
    this.addTurns(
      { id: this.nextId++, role: 'visitor', text: question },
      { id: this.nextId++, role: 'pending' },
    );
    let reply: AssistantTurn;
    try {
      reply = replyFor(await withTimeout(engine.query(question), this.timeoutMs()), this.nextId++);
    } catch {
      reply = errorReply(this.nextId++);
    }
    // Cleared, replaced or removed meanwhile: the answer belongs to a forgotten conversation.
    if (generation !== this.generation) return;
    this.pending = false;
    this.semanticStatus = this.semantic && { ...this.semantic.status };
    this.turns = this.turns.filter((turn) => turn.role !== 'pending');
    this.addTurns(reply);
  }

  private addTurns(...turns: Turn[]): void {
    this.turns = [...this.turns, ...turns].slice(-MAX_TRANSCRIPT_TURNS);
  }

  private timeoutMs(): number {
    return Math.max(QUERY_TIMEOUT_MS, (this.engineOptions.semanticWaitMs ?? 0) + 5000);
  }

  /** Clears the transcript and the engine's memory, and drops answers still pending. */
  private forget(): void {
    this.generation++;
    this.turns = [];
    this.pending = false;
    this.activeEngine?.reset();
  }

  /** Builds the engine from `knowledge`, unless an engine was given. */
  private prepare(): void {
    this.ownEngine?.dispose();
    this.ownEngine = undefined;
    const failed = (error: unknown) => {
      this.setup = { state: 'failed', subject: '', suggestions: [] };
      this.dispatchEvent(
        new CustomEvent('assistant-error', { detail: { error }, bubbles: true, composed: true }),
      );
    };
    if (this.knowledge === undefined) {
      this.setup = { state: this.engine ? 'ready' : 'waiting', subject: '', suggestions: [] };
      return;
    }
    const validation = validateKnowledgeBase(this.knowledge);
    if (!validation.ok) {
      failed(validation.issues);
      return;
    }
    const { knowledgeBase } = validation;
    if (!this.engine) {
      try {
        this.ownEngine = createAssistantEngine(knowledgeBase, {
          ...this.engineOptions,
          ...(this.semantic ? { semantic: this.semantic } : {}),
        });
      } catch (error) {
        failed(error);
        return;
      }
    }
    this.setup = {
      state: 'ready',
      subject: knowledgeBase.profile.displayName,
      suggestions: knowledgeBase.suggestedQuestions,
    };
  }

  private watchSemantic(): void {
    this.unsubscribe?.();
    this.unsubscribe = this.semantic?.subscribe?.((status) => {
      const previous = this.semanticStatus?.state;
      this.semanticStatus = { ...status };
      // Only state changes the visitor caused are announced, and never progress.
      if (this.started && status.state !== previous) this.announce(announceSemantic(status.state));
    });
    this.semanticStatus = this.semantic && { ...this.semantic.status };
  }

  /** Starts loading semantic search once. Answers never wait for it. */
  private startSemantic = (): void => {
    const semantic = this.semantic;
    if (!semantic || this.started === semantic) return;
    this.started = semantic;
    semantic.load?.().catch(() => undefined);
    this.semanticStatus = { ...semantic.status };
  };

  private announce(text: string): void {
    if (!text) return;
    // Emptied first, so that the same message is announced again.
    this.announcement = '';
    void this.updateComplete.then(() => {
      this.announcement = text;
    });
  }

  private syncDialog(): void {
    const dialog = this.renderRoot.querySelector('dialog');
    if (!dialog) return;
    if (this.open && !dialog.open && this.isConnected) {
      dialog.showModal();
      // A closed dialog has no size, so the transcript could not scroll while closed.
      this.scrollToLatest();
      this.startSemantic();
      this.input?.focus({ preventScroll: true });
    } else if (!this.open && dialog.open) {
      dialog.close();
    }
  }

  /** Escape closes the dialog through `open`, so that the state stays in one place. */
  private onCancel = (event: Event): void => {
    event.preventDefault();
    this.open = false;
  };

  /** The dialog closed, by `close()` or by the browser: return focus to the launcher. */
  private onDialogClosed = (): void => {
    this.open = false;
    this.renderRoot.querySelector<HTMLButtonElement>('.launcher')?.focus({ preventScroll: true });
  };
}

/** Options are numbers and a map of strings, so equal JSON means equal options. */
function sameOptions(previous: unknown, next: AssistantEngineOptions): boolean {
  return JSON.stringify(previous) === JSON.stringify(next);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The answer took too long.'));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}
