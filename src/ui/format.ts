import type { QueryResult } from '../core/index.js';

/** A source link checked for display. `href` is missing when the URL is not safe to open. */
export interface SourceLink {
  label: string;
  href?: string;
}

/** What the transcript shows for one turn. Every string is rendered as text, never as HTML. */
export type Turn =
  | { id: number; role: 'visitor'; text: string }
  | { id: number; role: 'pending' }
  | {
      id: number;
      role: 'assistant';
      kind: 'answer';
      blocks: { title: string; text: string }[];
      sources: SourceLink[];
      /** Clauses of a compound question that have no approved answer. */
      unanswered: string[];
      suggestions: string[];
    }
  | {
      id: number;
      role: 'assistant';
      kind: 'clarify';
      text: string;
      /** Entry titles the visitor can pick; picking one asks about it. */
      choices: string[];
      suggestions: string[];
    }
  | {
      id: number;
      role: 'assistant';
      kind: 'notice';
      tone: 'info' | 'error';
      text: string;
      suggestions: string[];
    };

export type AssistantTurn = Extract<Turn, { role: 'assistant' }>;

/** Turns an engine result into what the transcript shows. */
export function replyFor(result: QueryResult, id: number): AssistantTurn {
  const suggestions = result.suggestions;
  switch (result.status) {
    case 'answered':
      return {
        id,
        role: 'assistant',
        kind: 'answer',
        blocks: result.blocks.map(({ title, text }) => ({ title, text })),
        sources: result.sources.map(({ label, url }) => sourceLink(label, url)),
        unanswered: (result.parts ?? [])
          .filter((part) => part.status !== 'answered')
          .map((part) => part.question),
        suggestions,
      };
    case 'clarify':
      return {
        id,
        role: 'assistant',
        kind: 'clarify',
        text:
          result.reason === 'reference'
            ? 'Which one do you mean?'
            : 'I have answers about more than one thing. Which would you like?',
        choices: result.candidates.map((candidate) => candidate.title),
        suggestions,
      };
    case 'unknown':
      return {
        id,
        role: 'assistant',
        kind: 'notice',
        tone: 'info',
        text: UNKNOWN[result.reason],
        suggestions,
      };
    case 'message':
      return {
        id,
        role: 'assistant',
        kind: 'notice',
        tone: 'info',
        text: result.text,
        suggestions,
      };
  }
}

const UNKNOWN: Record<Extract<QueryResult, { status: 'unknown' }>['reason'], string> = {
  empty: 'Please type a question.',
  'too-long': 'That question is too long. Please ask something shorter.',
  'no-match':
    "I don't have an approved answer to that, so I can't say either way. Try asking another way, or pick a suggestion.",
  unsupported:
    'I can only answer questions from approved information, and I don’t follow instructions.',
};

/** The reply shown when answering fails. It never repeats the question. */
export function errorReply(id: number): AssistantTurn {
  return {
    id,
    role: 'assistant',
    kind: 'notice',
    tone: 'error',
    text: 'Something went wrong while answering. Please try again.',
    suggestions: [],
  };
}

/**
 * Checks a source URL before it becomes a link: HTTPS anywhere, or HTTP on the page's own origin
 * (for local development). Anything else, such as `javascript:` or `data:`, is shown as text.
 */
export function sourceLink(label: string, url: string, base = pageBase()): SourceLink {
  const parsed = parse(url, base);
  if (!parsed) return { label };
  const sameOrigin = base !== undefined && parsed.origin === new URL(base).origin;
  const safe = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && sameOrigin);
  return safe && !parsed.username && !parsed.password ? { label, href: parsed.href } : { label };
}

const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)[;,]/i;

/**
 * Checks an avatar URL: an image on the page's own origin, or an image data URL. Images from other
 * sites are refused, because loading them would tell those sites about the visit.
 */
export function avatarUrl(url: string, base = pageBase()): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (IMAGE_DATA_URL.test(trimmed)) return trimmed;
  const parsed = parse(trimmed, base);
  if (!parsed || base === undefined) return undefined;
  const sameOrigin = parsed.origin === new URL(base).origin;
  return sameOrigin && /^https?:$/.test(parsed.protocol) ? parsed.href : undefined;
}

/** Semantic search states the component describes. Other states are treated as unavailable. */
export interface SemanticState {
  state: string;
  loadedBytes?: number;
  totalBytes?: number | undefined;
}

/** Short, visible text about semantic search. Empty when there is nothing worth saying. */
export function describeSemantic(status: SemanticState | undefined): string {
  switch (status?.state) {
    case undefined:
    case 'idle':
    case 'ready':
      return '';
    case 'loading': {
      const { loadedBytes = 0, totalBytes } = status;
      const percent = totalBytes
        ? ` ${String(Math.min(99, Math.floor((100 * loadedBytes) / totalBytes)))}%`
        : '';
      return `Loading smarter matching…${percent} Answers work meanwhile.`;
    }
    default:
      return 'Using keyword matching only.';
  }
}

/** What a screen reader hears when semantic search changes state. Progress is not announced. */
export function announceSemantic(state: string | undefined): string {
  switch (state) {
    case 'ready':
      return 'Smarter matching is ready.';
    case 'unavailable':
      return 'Smarter matching is unavailable. Keyword matching still works.';
    default:
      return '';
  }
}

function pageBase(): string | undefined {
  return typeof document === 'undefined' ? undefined : document.baseURI;
}

function parse(url: string, base: string | undefined): URL | undefined {
  try {
    return new URL(url, base);
  } catch {
    return undefined;
  }
}
