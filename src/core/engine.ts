import {
  isInstruction,
  joinedNames,
  messageKind,
  splitClauses,
  traitsOf,
  type MessageKind,
  type QuestionTraits,
} from './conversation/intent.js';
import { KnowledgeBaseError } from './knowledge/error.js';
import type { KnowledgeBase, KnowledgeEntry, KnowledgeSource } from './knowledge/types.js';
import { validateKnowledgeBase } from './knowledge/validate.js';
import { decide, type RankedId, type RetrievalMode } from './retrieval/hybrid.js';
import { LexicalRetriever } from './retrieval/lexical.js';
import type { RetrievalCandidate, Retriever } from './retrieval/types.js';

export type { MessageKind } from './conversation/intent.js';
export type { RetrievalMode } from './retrieval/hybrid.js';

/**
 * A semantic retriever the engine may use, such as the one from
 * `@alecbytes/portfolio-assistant/semantic`. It is used only while `status.state` is `'ready'`, so
 * a question never waits for the model to load.
 */
export interface SemanticSource extends Retriever {
  readonly status: { readonly state: string };
}

export interface EngineOptions {
  /**
   * Share of the question's meaningful words an entry must contain to answer it, above 0 and up to
   * 1. Higher values abstain more often. Default: 0.8.
   */
  minCoverage?: number;
  /**
   * Ask for clarification when another entry scores at least this share of the best score, above 0
   * and up to 1. Lower values ask more often. Default: 0.95.
   */
  ambiguityRatio?: number;
  /** Semantic search, used when ready. Without it, or until it is ready, answers are lexical. */
  semantic?: SemanticSource;
  /**
   * Cosine similarity a question needs with an entry before semantic search alone may answer it,
   * above 0 and up to 1. Default: 0.55.
   */
  minSimilarity?: number;
  /**
   * How far ahead of the next entry, in cosine similarity, the most similar entry must be before
   * semantic search may answer or break a tie, above 0 and up to 1. Default: 0.1.
   */
  similarityMargin?: number;
  /** Longest wait for semantic results before answering without them. Default: 1500 ms. */
  semanticWaitMs?: number;
  /** Replaces the fixed reply for greetings, thanks, goodbyes or requests for help. */
  messages?: Partial<Record<MessageKind, string>>;
}

/** Approved content from one entry. */
export interface AnswerBlock {
  entryId: string;
  title: string;
  /** The entry's answer, unchanged. Plain text: never render it as HTML. */
  text: string;
  sources: KnowledgeSource[];
}

export interface RankedEntry {
  entryId: string;
  title: string;
  /** Ranks entries for one question. Not a probability, and not comparable between questions. */
  score: number;
}

/** How one clause of a compound question was handled. */
export interface QueryPart {
  question: string;
  status: 'answered' | 'clarify' | 'unknown';
  /** Entries answering the clause, or to choose from. Empty when there is no approved answer. */
  entryIds: string[];
}

interface ResultBase {
  /** Questions the visitor could ask next. */
  suggestions: string[];
}

interface SearchResultBase extends ResultBase {
  /** `hybrid` when semantic results were used, `lexical` otherwise. */
  mode: RetrievalMode;
}

export type QueryResult =
  | (SearchResultBase & {
      status: 'answered';
      /** One block per entry, each with its own sources. */
      blocks: AnswerBlock[];
      /** The sources of all blocks, without repeated URLs. */
      sources: KnowledgeSource[];
      /** Entries that could answer the question, best first. */
      candidates: RankedEntry[];
      /** For a compound question, each clause in order, including those with no answer. */
      parts?: QueryPart[];
    })
  | (SearchResultBase & {
      status: 'clarify';
      /**
       * `ambiguous`: entries match about equally well. `reference`: the question says "it" or
       * similar, and several earlier entries could be meant.
       */
      reason: 'ambiguous' | 'reference';
      /** Entries to choose from, best first. */
      candidates: RankedEntry[];
    })
  | (SearchResultBase & {
      status: 'unknown';
      /**
       * `no-match` means there is no approved answer, not that the answer is "no". `unsupported`
       * means the text tries to instruct the assistant, which it never follows.
       */
      reason: 'empty' | 'too-long' | 'no-match' | 'unsupported';
    })
  | (ResultBase & {
      status: 'message';
      kind: MessageKind;
      /** A fixed reply with no facts from the knowledge base. */
      text: string;
    });

/** What the engine remembers of the conversation. It is kept in memory only. */
export interface ConversationState {
  /** Entities that "it" and similar words may refer to. */
  entityIds: string[];
  /** Entries of the latest answer or clarification. */
  entryIds: string[];
  /** The latest turns, oldest first, at most `MAX_RECENT_TURNS`. */
  recentTurns: { status: QueryResult['status']; entryIds: string[] }[];
}

export interface AssistantEngine {
  /** Answers a question. Questions are answered one at a time, in the order asked. */
  query: (question: string) => Promise<QueryResult>;
  /** A copy of the conversation state. */
  readonly conversation: ConversationState;
  /** Forgets the conversation. Answers still pending do not change it afterwards. */
  reset: () => void;
  /** Forgets the conversation and refuses further questions. Does not dispose `semantic`. */
  dispose: () => void;
}

/** Longest question the engine accepts, in UTF-16 code units. */
export const MAX_QUESTION_LENGTH = 500;
/** Turns kept in `ConversationState.recentTurns`. */
export const MAX_RECENT_TURNS = 10;
/** Turns without an answer after which "it" no longer refers to the last answer. */
export const CONTEXT_TURNS = 3;

const MAX_CANDIDATES = 5;
const MAX_SUGGESTIONS = 3;

/** Timers exist in every JavaScript host, but core is compiled without host types. */
const timers = globalThis as unknown as {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

interface Context {
  entityIds: string[];
  entryIds: string[];
  /** The previous turn offered a choice, so "it" has no single meaning. */
  ambiguous: boolean;
  /** Turns since the context was set. */
  age: number;
}

const EMPTY_CONTEXT: Context = { entityIds: [], entryIds: [], ambiguous: false, age: 0 };

type SearchResult = Exclude<QueryResult, { status: 'message' }>;

interface Single {
  result: SearchResult;
  /** Every meaningful word of the question was found in the answer. */
  complete: boolean;
  /** Entities the question named, or that "it" was taken to mean. */
  entityIds: string[];
}

/**
 * Creates an engine that answers questions from a knowledge base. It is ready immediately and uses
 * no network, model or browser features unless given semantic search.
 *
 * @throws {KnowledgeBaseError} If the knowledge base is invalid.
 * @throws {RangeError} If an option is out of range.
 */
export function createAssistantEngine(data: unknown, options: EngineOptions = {}): AssistantEngine {
  const {
    minCoverage = 0.8,
    ambiguityRatio = 0.95,
    minSimilarity = 0.55,
    similarityMargin = 0.1,
    semanticWaitMs = 1500,
    semantic,
  } = options;
  assertShare('minCoverage', minCoverage);
  assertShare('ambiguityRatio', ambiguityRatio);
  assertShare('minSimilarity', minSimilarity);
  assertShare('similarityMargin', similarityMargin);
  if (!(semanticWaitMs > 0 && semanticWaitMs <= 60_000)) {
    throw new RangeError('semanticWaitMs must be above 0 and at most 60000.');
  }
  const validation = validateKnowledgeBase(data);
  if (!validation.ok) throw new KnowledgeBaseError(validation.issues);

  const { knowledgeBase } = validation;
  const thresholds = { minCoverage, ambiguityRatio, minSimilarity, similarityMargin };
  const entries = new Map(knowledgeBase.entries.map((entry) => [entry.id, entry]));
  const byCategory = new Map<string, string[]>();
  for (const { id, category } of knowledgeBase.entries) {
    byCategory.set(category, [...(byCategory.get(category) ?? []), id]);
  }
  const lexical = new LexicalRetriever(knowledgeBase);
  const names = joinedNames(
    knowledgeBase.entries.flatMap(({ title, answer, aliases, keywords }) => [
      title,
      answer,
      ...aliases,
      ...keywords,
    ]),
  );
  const messages = { ...defaultMessages(knowledgeBase), ...options.messages };
  const starters = defaultSuggestions(knowledgeBase);

  let context = EMPTY_CONTEXT;
  let recentTurns: ConversationState['recentTurns'] = [];
  let generation = 0;
  let disposed = false;
  let queue: Promise<unknown> = Promise.resolve();

  async function semanticMatches(text: string): Promise<RetrievalCandidate[] | undefined> {
    if (semantic?.status.state !== 'ready') return undefined;
    let timer: unknown;
    const timeout = new Promise<undefined>((resolve) => {
      timer = timers.setTimeout(() => {
        resolve(undefined);
      }, semanticWaitMs);
    });
    try {
      const matches = await Promise.race([semantic.retrieve(text), timeout]);
      // Entries missing from this knowledge base are never answered.
      return matches?.filter(({ entryId }) => entries.has(entryId));
    } catch {
      return undefined;
    } finally {
      timers.clearTimeout(timer);
    }
  }

  /**
   * Searches for one question, optionally with extra text naming the entity "it" refers to.
   * `unresolvedReference`: the question says "it", but nothing earlier says what it means.
   */
  async function search(
    question: string,
    traits: QuestionTraits,
    referent?: { lexical: string; semantic: string },
    unresolvedReference = false,
  ) {
    const analysis = lexical.analyze(referent ? `${question} ${referent.lexical}` : question);
    const exact = analysis.candidates[0]?.exact === true;
    const matches = exact
      ? undefined
      : await semanticMatches(referent ? `${question} ${referent.semantic}` : question);
    const decision = decide(analysis, matches, traits, thresholds, {
      unresolvedReference,
      categoryOf: (id) => entries.get(id)?.category,
      entriesIn: (category) => byCategory.get(category) ?? [],
    });
    return { decision, mode: matches ? 'hybrid' : 'lexical', analysis } as const;
  }

  function toSingle(
    { decision, mode, analysis }: Awaited<ReturnType<typeof search>>,
    referentIds: string[] = [],
  ): Single {
    const entityIds = analysis.entityIds.length > 0 ? analysis.entityIds : referentIds;
    switch (decision.status) {
      case 'answered': {
        const entry = entries.get(decision.entryId);
        if (!entry) break;
        const candidates = rank(decision.candidates);
        const block = toBlock(entry);
        return {
          result: {
            status: 'answered',
            mode,
            blocks: [block],
            sources: block.sources.map((source) => ({ ...source })),
            candidates,
            suggestions: followUps([entry], decision.candidates),
          },
          complete: decision.complete,
          entityIds,
        };
      }
      case 'clarify': {
        const candidates = rank(decision.candidates);
        return {
          result: {
            status: 'clarify',
            mode,
            reason: 'ambiguous',
            candidates,
            suggestions: candidates.slice(0, MAX_SUGGESTIONS).map(({ title }) => title),
          },
          complete: false,
          entityIds,
        };
      }
    }
    return {
      result: { status: 'unknown', mode, reason: 'no-match', suggestions: starters },
      complete: false,
      entityIds,
    };
  }

  async function answerOne(question: string, current: Context): Promise<Single> {
    const traits = traitsOf(question);
    const namesEntity = lexical.analyze(question).entityIds.length > 0;
    const usesContext = traits.reference && current.entityIds.length > 0 && !namesEntity;
    if (!usesContext) {
      const unresolved = traits.reference && !namesEntity && current.entityIds.length === 0;
      return toSingle(await search(question, traits, undefined, unresolved));
    }

    const [entityId] = current.entityIds;
    if (current.ambiguous || current.entityIds.length > 1 || entityId === undefined) {
      const candidates = rank(current.entryIds.map((id) => ({ entryId: id, score: 0 })));
      return {
        result: {
          status: 'clarify',
          mode: 'lexical',
          reason: 'reference',
          candidates,
          suggestions: candidates.slice(0, MAX_SUGGESTIONS).map(({ title }) => title),
        },
        complete: false,
        entityIds: [],
      };
    }

    // "it" means the one entity of the previous answer.
    const entry = current.entryIds
      .map((id) => entries.get(id))
      .find((candidate) => candidate?.entityIds.includes(entityId));
    const referent = { lexical: entityId, semantic: entry?.title ?? entityId };
    return toSingle(await search(question, traits, referent), [entityId]);
  }

  /** Answers a question, or each of its clauses when that answers more of it. */
  async function answerTurn(question: string, current: Context): Promise<Single> {
    const whole = await answerOne(question, current);
    if (whole.result.status === 'answered' && whole.complete) return whole;

    const clauses = splitClauses(question, names);
    if (clauses.length === 0) return whole;
    const parts: { question: string; single: Single }[] = [];
    for (const clause of clauses) {
      parts.push({ question: clause, single: await answerOne(clause, current) });
    }
    const answered = parts.flatMap(({ single }) =>
      single.result.status === 'answered' ? [single.result] : [],
    );
    if (answered.length === 0) return whole;

    const blocks = uniqueBy(
      answered.flatMap((result) => result.blocks),
      ({ entryId }) => entryId,
    );
    const answeredEntries = blocks.flatMap(({ entryId }) => entries.get(entryId) ?? []);
    const combined: SearchResult = {
      status: 'answered',
      mode: parts.some(({ single }) => single.result.mode === 'hybrid') ? 'hybrid' : 'lexical',
      blocks,
      sources: uniqueBy(
        blocks.flatMap((block) => block.sources),
        ({ url }) => url,
      ).map((source) => ({ ...source })),
      candidates: uniqueBy(
        answered.flatMap((result) => result.candidates),
        ({ entryId }) => entryId,
      ).slice(0, MAX_CANDIDATES),
      parts: parts.map(({ question: text, single: { result } }) => ({
        question: text,
        status: result.status,
        entryIds:
          result.status === 'answered'
            ? result.blocks.map(({ entryId }) => entryId)
            : result.status === 'clarify'
              ? result.candidates.map(({ entryId }) => entryId)
              : [],
      })),
      suggestions: followUps(answeredEntries, []),
    };
    return {
      result: combined,
      complete: false,
      entityIds: [...new Set(parts.flatMap(({ single }) => single.entityIds))],
    };
  }

  async function runTurn(question: string, started: number): Promise<QueryResult> {
    const current = context;
    let result: QueryResult;
    let next: Context = { ...current, age: current.age + 1 };

    if (!question.trim()) {
      result = { status: 'unknown', mode: 'lexical', reason: 'empty', suggestions: starters };
    } else if (question.length > MAX_QUESTION_LENGTH) {
      result = { status: 'unknown', mode: 'lexical', reason: 'too-long', suggestions: starters };
    } else if (isInstruction(question)) {
      result = { status: 'unknown', mode: 'lexical', reason: 'unsupported', suggestions: starters };
    } else {
      const kind = messageKind(question);
      if (kind) {
        result = { status: 'message', kind, text: messages[kind], suggestions: starters };
      } else {
        const single = await answerTurn(question, current);
        result = single.result;
        next = nextContext(current, single, entries);
      }
    }

    if (started === generation && !disposed) {
      context = next.age >= CONTEXT_TURNS ? EMPTY_CONTEXT : next;
      recentTurns = [...recentTurns, { status: result.status, entryIds: resultIds(result) }].slice(
        -MAX_RECENT_TURNS,
      );
    }
    return result;
  }

  function rank(ids: readonly RankedId[]): RankedEntry[] {
    return ids.slice(0, MAX_CANDIDATES).map(({ entryId, score }) => ({
      entryId,
      title: entries.get(entryId)?.title ?? entryId,
      score,
    }));
  }

  /** Suggests the other entries that matched, then the entries related to the answers. */
  function followUps(answers: readonly KnowledgeEntry[], matches: readonly RankedId[]): string[] {
    const ids = new Set([
      ...matches.map(({ entryId }) => entryId),
      ...answers.flatMap(({ relatedIds }) => relatedIds),
    ]);
    for (const { id } of answers) ids.delete(id);
    const questions = [...ids].flatMap((id) => entries.get(id) ?? []).map(questionFor);
    return questions.slice(0, MAX_SUGGESTIONS);
  }

  return {
    query(question) {
      if (disposed) return Promise.reject(new Error('The engine was disposed.'));
      const started = generation;
      const turn = queue.then(() => runTurn(question, started));
      queue = turn.catch(() => undefined);
      return turn;
    },
    get conversation() {
      return {
        entityIds: [...context.entityIds],
        entryIds: [...context.entryIds],
        recentTurns: recentTurns.map((turn) => ({ ...turn, entryIds: [...turn.entryIds] })),
      };
    },
    reset,
    dispose() {
      reset();
      disposed = true;
    },
  };

  function reset(): void {
    generation++;
    context = EMPTY_CONTEXT;
    recentTurns = [];
  }
}

/** The context after a turn. Turns without an answer or choice keep the earlier context. */
function nextContext(
  current: Context,
  { result, entityIds }: Single,
  entries: ReadonlyMap<string, KnowledgeEntry>,
): Context {
  if (result.status === 'answered') {
    const answered = result.blocks.flatMap(({ entryId }) => entries.get(entryId) ?? []);
    const entities = new Set(answered.flatMap((entry) => entry.entityIds));
    // A question naming one of an entry's entities makes that one the referent.
    const named = entityIds.filter((id) => entities.has(id));
    const referents = named.length > 0 ? named : [...entities];
    return {
      entityIds: referents,
      entryIds: answered.map(({ id }) => id),
      ambiguous: referents.length > 1,
      age: 0,
    };
  }
  if (result.status === 'clarify' && result.reason === 'ambiguous') {
    const ids = result.candidates.map(({ entryId }) => entryId);
    const entities = ids.flatMap((id) => entries.get(id)?.entityIds ?? []);
    return { entityIds: [...new Set(entities)], entryIds: ids, ambiguous: true, age: 0 };
  }
  return { ...current, age: current.age + 1 };
}

function resultIds(result: QueryResult): string[] {
  switch (result.status) {
    case 'answered':
      return result.blocks.map(({ entryId }) => entryId);
    case 'clarify':
      return result.candidates.map(({ entryId }) => entryId);
    default:
      return [];
  }
}

function toBlock({ id, title, answer, sources }: KnowledgeEntry): AnswerBlock {
  return { entryId: id, title, text: answer, sources: sources.map((source) => ({ ...source })) };
}

function defaultSuggestions({ suggestedQuestions, entries }: KnowledgeBase): string[] {
  const questions = suggestedQuestions.length > 0 ? suggestedQuestions : entries.map(questionFor);
  return questions.slice(0, MAX_SUGGESTIONS);
}

function defaultMessages({ profile, entries }: KnowledgeBase): Record<MessageKind, string> {
  const name = profile.displayName;
  const topics = [...new Set(entries.map(({ category }) => category.toLowerCase()))];
  const list =
    topics.length > 1 ? `${topics.slice(0, -1).join(', ')} and ${topics.at(-1) ?? ''}` : topics[0];
  return {
    greeting: `Hello! I can answer questions about ${name}. What would you like to know?`,
    thanks: `You're welcome. Is there anything else you'd like to know about ${name}?`,
    goodbye: 'Goodbye, and thanks for visiting.',
    help: `I answer questions about ${name} using only information ${name} has approved${
      list ? `, such as ${list}` : ''
    }. I can't answer other questions or share private details.`,
  };
}

function questionFor({ aliases, title }: KnowledgeEntry): string {
  return aliases[0] ?? title;
}

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const value = key(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function assertShare(name: string, value: number): void {
  if (!(value > 0 && value <= 1)) throw new RangeError(`${name} must be above 0 and at most 1.`);
}
