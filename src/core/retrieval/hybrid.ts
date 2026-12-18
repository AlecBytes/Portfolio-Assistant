import type { QuestionTraits } from '../conversation/intent.js';
import type { LexicalAnalysis, LexicalCandidate } from './lexical.js';
import type { RetrievalCandidate } from './types.js';

export interface DecisionThresholds {
  minCoverage: number;
  ambiguityRatio: number;
  minSimilarity: number;
  similarityMargin: number;
}

export type RetrievalMode = 'lexical' | 'hybrid';

export interface RankedId {
  entryId: string;
  score: number;
}

export type Decision =
  | { status: 'answered'; entryId: string; candidates: RankedId[]; complete: boolean }
  | { status: 'clarify'; candidates: RankedId[] }
  | { status: 'unknown' };

/** Constant of reciprocal rank fusion. 60 is the value commonly used, from Cormack et al. 2009. */
const FUSION_K = 60;

/**
 * A lexical runner-up scoring at least this share of the best entry is close enough that, if
 * semantic similarity decisively prefers it, the engine asks instead of answering.
 */
const CLOSE_RATIO = 0.85;

/** Categories that hold skills, by the naming convention in docs/knowledge-base.md. */
const SKILL_CATEGORIES = new Set(['skills', 'skill']);

/** What the decision needs to know about the knowledge base and the conversation. */
export interface DecisionContext {
  /** The question says "it" or similar, but nothing earlier says what it refers to. */
  unresolvedReference: boolean;
  categoryOf: (entryId: string) => string | undefined;
  entriesIn: (category: string) => readonly string[];
}

/**
 * Decides how to answer from lexical results and, if available, semantic results.
 *
 * Lexical evidence decides when there is any: an entry must contain most of the question's words.
 * Semantic similarity answers only questions no entry passes that test, and breaks a lexical tie,
 * both only when it is decisive and the question has none of the features it handles poorly.
 * When the evidence points to several entries rather than one, the engine offers a choice.
 * Candidate lists are ordered by reciprocal rank fusion of both rankings, never by adding scores.
 */
export function decide(
  lexical: LexicalAnalysis,
  semantic: readonly RetrievalCandidate[] | undefined,
  traits: QuestionTraits,
  thresholds: DecisionThresholds,
  context: DecisionContext,
): Decision {
  const { minCoverage, ambiguityRatio, similarityMargin } = thresholds;
  const matches = lexical.candidates.filter(({ coverage }) => coverage >= minCoverage);
  const order = semantic ? fusedOrder(matches, semantic) : lexicalOrder(matches);
  const [best] = matches;
  const vetoed = semanticVetoed(lexical, traits);
  const choose = (ids: readonly string[]): Decision => ({
    status: 'clarify',
    candidates: ordered(ids, order, semantic),
  });

  if (best?.exact) {
    const exact = matches.filter((match) => match.exact);
    return exact.length > 1 ? choose(exact.map(({ entryId }) => entryId)) : answer(best, order);
  }

  // "Is it released?" with nothing earlier to refer to: any of the matching entries may be meant.
  if (context.unresolvedReference && matches.length > 1) {
    return choose(matches.map(({ entryId }) => entryId));
  }

  // "Tell me about Casey's education": the question names a category with several entries.
  if (lexical.categoryEntryIds.length > 1) return choose(lexical.categoryEntryIds);

  // Generic words alone, as in "Where has Casey worked?", do not single out one of several entries.
  const weak = lexical.genericOnly && matches.length > 1;

  if (best && !weak) {
    let tied = matches.filter((match) => isTied(match, best, ambiguityRatio));
    const skills = tied.filter(({ category }) => SKILL_CATEGORIES.has(category));
    if (tied.length > 1 && traits.usage && skills.length === 1) {
      // "Does Casey know Go?": a skills entry answers what someone knows or uses.
      tied = skills;
    } else if (tied.length > 1 && semantic && !vetoed) {
      const pick = decisive(semantic, new Set(tied.map(({ entryId }) => entryId)), thresholds);
      if (pick) tied = tied.filter(({ entryId }) => entryId === pick);
    } else if (
      tied.length === 1 &&
      semantic &&
      !vetoed &&
      !(traits.usage && SKILL_CATEGORIES.has(best.category))
    ) {
      // A close lexical runner-up that semantic similarity clearly prefers makes it a choice.
      const rivals = matches.filter(
        (match) =>
          match !== best &&
          match.score >= best.score * CLOSE_RATIO &&
          similarity(semantic, match.entryId) - similarity(semantic, best.entryId) >=
            similarityMargin - 1e-9,
      );
      if (rivals.length > 0) return choose([best, ...rivals].map(({ entryId }) => entryId));
    }
    const [single] = tied;
    if (tied.length > 1 || !single) return choose(tied.map(({ entryId }) => entryId));
    return answer(single, order);
  }

  if (semantic && !vetoed) {
    const ids = new Set(semantic.map(({ entryId }) => entryId));
    const pick = decisive(semantic, ids, thresholds);
    const partial = lexical.candidates.some(
      ({ entryId, partial: isPartial }) => entryId === pick && isPartial,
    );
    // With only generic words, the most relevant entry by words and the most similar one may
    // differ, as for "What languages does Casey know?": then either may be meant.
    if (pick && weak && best && pick !== best.entryId && matches.some((m) => m.entryId === pick)) {
      return choose([best.entryId, pick]);
    }
    if (pick && !partial) {
      const rank = semantic.findIndex(({ entryId }) => entryId === pick) + 1;
      return {
        status: 'answered',
        entryId: pick,
        candidates: [{ entryId: pick, score: fused(undefined, rank) }],
        complete: false,
      };
    }
    const category = closeCategory(semantic, thresholds, context);
    if (category.length > 1) return choose(category);
  }
  if (weak) return choose(matches.map(({ entryId }) => entryId));
  return { status: 'unknown' };
}

function answer(match: LexicalCandidate, order: readonly RankedId[]): Decision {
  return {
    status: 'answered',
    entryId: match.entryId,
    candidates: answerFirst(match.entryId, order),
    complete: match.exact || match.coverage === 1,
  };
}

/**
 * When the two most similar entries are close and in the same category, as for "Who is Casey's
 * employer right now?" between two jobs, the entries of that category to choose from.
 */
function closeCategory(
  semantic: readonly RetrievalCandidate[],
  { minSimilarity, similarityMargin }: DecisionThresholds,
  context: DecisionContext,
): readonly string[] {
  const [top, next] = semantic;
  if (!top || !next || top.score < minSimilarity) return [];
  if (top.score - next.score >= similarityMargin - 1e-9) return [];
  const category = context.categoryOf(top.entryId);
  if (category === undefined || context.categoryOf(next.entryId) !== category) return [];
  return context.entriesIn(category);
}

function similarity(semantic: readonly RetrievalCandidate[], entryId: string): number {
  return semantic.find((match) => match.entryId === entryId)?.score ?? -1;
}

/** The given entries, in the order of `order`, then by semantic rank, then as given. */
function ordered(
  ids: readonly string[],
  order: readonly RankedId[],
  semantic: readonly RetrievalCandidate[] | undefined,
): RankedId[] {
  const wanted = new Set(ids);
  const result = order.filter(({ entryId }) => wanted.has(entryId));
  const placed = new Set(result.map(({ entryId }) => entryId));
  const rest = [...wanted].filter((id) => !placed.has(id));
  const rank = (id: string) => {
    const index = semantic?.findIndex(({ entryId }) => entryId === id) ?? -1;
    return index < 0 ? Infinity : index;
  };
  rest.sort((a, b) => rank(a) - rank(b));
  return [...result, ...rest.map((entryId) => ({ entryId, score: 0 }))];
}

/** Questions where a similar meaning is not enough evidence. See `QuestionTraits`. */
function semanticVetoed(lexical: LexicalAnalysis, traits: QuestionTraits): boolean {
  return (
    lexical.entityIds.length > 0 ||
    lexical.unknownNames.length > 0 ||
    traits.negation ||
    traits.sensitive ||
    traits.speculative
  );
}

/**
 * The entry among `ids` that semantic similarity clearly prefers: similar enough, and ahead of
 * the next entry by at least the margin. A nearest neighbor alone is not evidence.
 */
function decisive(
  semantic: readonly RetrievalCandidate[],
  ids: ReadonlySet<string>,
  { minSimilarity, similarityMargin }: DecisionThresholds,
): string | undefined {
  const scores = [...ids]
    .map((entryId) => ({
      entryId,
      score: semantic.find((match) => match.entryId === entryId)?.score ?? -1,
    }))
    .sort((a, b) => b.score - a.score);
  const [top, next] = scores;
  if (!top || top.score < minSimilarity) return undefined;
  return top.score - (next?.score ?? -1) >= similarityMargin - 1e-9 ? top.entryId : undefined;
}

function isTied(match: LexicalCandidate, best: LexicalCandidate, ambiguityRatio: number): boolean {
  if (best.exact) return match.exact;
  return match.score >= best.score * ambiguityRatio;
}

function lexicalOrder(matches: readonly LexicalCandidate[]): RankedId[] {
  return matches.map(({ entryId, score }) => ({ entryId, score }));
}

/** Orders entries that passed the lexical test by the sum of 1 / (k + rank) over both rankings. */
function fusedOrder(
  matches: readonly LexicalCandidate[],
  semantic: readonly RetrievalCandidate[],
): RankedId[] {
  const semanticRanks = new Map(semantic.map(({ entryId }, index) => [entryId, index + 1]));
  return matches
    .map(({ entryId, exact }, index) => ({
      entryId,
      exact,
      lexicalRank: index + 1,
      score: fused(index + 1, semanticRanks.get(entryId)),
    }))
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) || b.score - a.score || a.lexicalRank - b.lexicalRank,
    )
    .map(({ entryId, score }) => ({ entryId, score }));
}

function fused(lexicalRank: number | undefined, semanticRank: number | undefined): number {
  const part = (rank: number | undefined) => (rank === undefined ? 0 : 1 / (FUSION_K + rank));
  return Math.round((part(lexicalRank) + part(semanticRank)) * 1e6) / 1e6;
}

function answerFirst(entryId: string, order: readonly RankedId[]): RankedId[] {
  const answer = order.find((item) => item.entryId === entryId);
  return [...(answer ? [answer] : []), ...order.filter((item) => item.entryId !== entryId)];
}
