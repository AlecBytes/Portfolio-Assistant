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
 * Decides how to answer from lexical results and, if available, semantic results.
 *
 * Lexical evidence decides when there is any: an entry must contain most of the question's words.
 * Semantic similarity answers only questions no entry passes that test, and breaks a lexical tie,
 * both only when it is decisive and the question has none of the features it handles poorly.
 * Candidate lists are ordered by reciprocal rank fusion of both rankings, never by adding scores.
 */
export function decide(
  lexical: LexicalAnalysis,
  semantic: readonly RetrievalCandidate[] | undefined,
  traits: QuestionTraits,
  thresholds: DecisionThresholds,
): Decision {
  const { minCoverage, ambiguityRatio } = thresholds;
  const matches = lexical.candidates.filter(({ coverage }) => coverage >= minCoverage);
  const order = semantic ? fusedOrder(matches, semantic) : lexicalOrder(matches);
  const [best] = matches;

  if (best) {
    let tied = matches.filter((match) => isTied(match, best, ambiguityRatio));
    if (tied.length > 1 && !best.exact && semantic && !semanticVetoed(lexical, traits)) {
      const pick = decisive(semantic, new Set(tied.map(({ entryId }) => entryId)), thresholds);
      if (pick) tied = tied.filter(({ entryId }) => entryId === pick);
    }
    const [answer] = tied;
    if (tied.length > 1 || !answer) {
      const ids = new Set(tied.map(({ entryId }) => entryId));
      return { status: 'clarify', candidates: order.filter(({ entryId }) => ids.has(entryId)) };
    }
    return {
      status: 'answered',
      entryId: answer.entryId,
      candidates: answerFirst(answer.entryId, order),
      complete: answer.exact || answer.coverage === 1,
    };
  }

  if (semantic && !semanticVetoed(lexical, traits)) {
    const ids = new Set(semantic.map(({ entryId }) => entryId));
    const pick = decisive(semantic, ids, thresholds);
    const partial = lexical.candidates.some(
      ({ entryId, partial: isPartial }) => entryId === pick && isPartial,
    );
    if (pick && !partial) {
      const rank = semantic.findIndex(({ entryId }) => entryId === pick) + 1;
      return {
        status: 'answered',
        entryId: pick,
        candidates: [{ entryId: pick, score: fused(undefined, rank) }],
        complete: false,
      };
    }
  }
  return { status: 'unknown' };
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
