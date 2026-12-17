import { KnowledgeBaseError } from './knowledge/error.js';
import type { KnowledgeBase, KnowledgeEntry, KnowledgeSource } from './knowledge/types.js';
import { validateKnowledgeBase } from './knowledge/validate.js';
import { LexicalRetriever, type LexicalCandidate } from './retrieval/lexical.js';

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

interface ResultBase {
  /** Questions the visitor could ask next. */
  suggestions: string[];
}

export type QueryResult =
  | (ResultBase & {
      status: 'answered';
      blocks: AnswerBlock[];
      /** Entries that could answer the question, best first. */
      candidates: RankedEntry[];
    })
  | (ResultBase & {
      status: 'clarify';
      /** Entries that match about equally well, best first. */
      candidates: RankedEntry[];
    })
  | (ResultBase & {
      status: 'unknown';
      /** `no-match` means there is no approved answer, not that the answer is "no". */
      reason: 'empty' | 'too-long' | 'no-match';
    });

export interface AssistantEngine {
  query: (question: string) => Promise<QueryResult>;
}

/** Longest question the engine accepts, in UTF-16 code units. */
export const MAX_QUESTION_LENGTH = 500;

const MAX_CANDIDATES = 5;
const MAX_SUGGESTIONS = 3;

/**
 * Creates an engine that answers questions from a knowledge base. It is ready immediately and uses
 * no network, model or browser features.
 *
 * @throws {KnowledgeBaseError} If the knowledge base is invalid.
 * @throws {RangeError} If an option is out of range.
 */
export function createAssistantEngine(data: unknown, options: EngineOptions = {}): AssistantEngine {
  const { minCoverage = 0.8, ambiguityRatio = 0.95 } = options;
  assertShare('minCoverage', minCoverage);
  assertShare('ambiguityRatio', ambiguityRatio);
  const validation = validateKnowledgeBase(data);
  if (!validation.ok) throw new KnowledgeBaseError(validation.issues);

  const { knowledgeBase } = validation;
  const entries = new Map(knowledgeBase.entries.map((entry) => [entry.id, entry]));
  const lexical = new LexicalRetriever(knowledgeBase);

  return {
    async query(question) {
      const suggestions = defaultSuggestions(knowledgeBase);
      if (!question.trim()) return { status: 'unknown', reason: 'empty', suggestions };
      if (question.length > MAX_QUESTION_LENGTH) {
        return { status: 'unknown', reason: 'too-long', suggestions };
      }

      const matches = (await lexical.retrieve(question)).filter(
        ({ coverage }) => coverage >= minCoverage,
      );
      const [best] = matches;
      const entry = best && entries.get(best.entryId);
      if (!entry) return { status: 'unknown', reason: 'no-match', suggestions };

      const tied = matches.filter((match) => isTied(match, best, ambiguityRatio));
      if (tied.length > 1) {
        const candidates = rank(tied, entries);
        return { status: 'clarify', candidates, suggestions: candidates.map(({ title }) => title) };
      }
      return {
        status: 'answered',
        blocks: [toBlock(entry)],
        candidates: rank(matches, entries),
        suggestions: followUps(entry, matches, entries),
      };
    },
  };
}

function isTied(match: LexicalCandidate, best: LexicalCandidate, ambiguityRatio: number): boolean {
  if (best.exact) return match.exact;
  return match.score >= best.score * ambiguityRatio;
}

function rank(
  matches: readonly LexicalCandidate[],
  entries: ReadonlyMap<string, KnowledgeEntry>,
): RankedEntry[] {
  return matches.slice(0, MAX_CANDIDATES).map(({ entryId, score }) => ({
    entryId,
    title: entries.get(entryId)?.title ?? entryId,
    score,
  }));
}

function toBlock({ id, title, answer, sources }: KnowledgeEntry): AnswerBlock {
  return { entryId: id, title, text: answer, sources: sources.map((source) => ({ ...source })) };
}

function defaultSuggestions({ suggestedQuestions, entries }: KnowledgeBase): string[] {
  const questions = suggestedQuestions.length > 0 ? suggestedQuestions : entries.map(questionFor);
  return questions.slice(0, MAX_SUGGESTIONS);
}

/** Suggests the other entries that matched, then the entries related to the answer. */
function followUps(
  answer: KnowledgeEntry,
  matches: readonly LexicalCandidate[],
  entries: ReadonlyMap<string, KnowledgeEntry>,
): string[] {
  const ids = new Set([...matches.map(({ entryId }) => entryId), ...answer.relatedIds]);
  ids.delete(answer.id);
  const questions = [...ids].flatMap((id) => entries.get(id) ?? []).map(questionFor);
  return questions.slice(0, MAX_SUGGESTIONS);
}

function questionFor({ aliases, title }: KnowledgeEntry): string {
  return aliases[0] ?? title;
}

function assertShare(name: string, value: number): void {
  if (!(value > 0 && value <= 1)) throw new RangeError(`${name} must be above 0 and at most 1.`);
}
