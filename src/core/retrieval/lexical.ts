import MiniSearch from 'minisearch';
import type { KnowledgeBase, KnowledgeEntry } from '../knowledge/types.js';
import { hasSameLetters, isMistypedFiller, stem, tokenize } from './text.js';
import type { RetrievalCandidate, Retriever } from './types.js';
import { Vocabulary } from './vocabulary.js';

export interface LexicalCandidate extends RetrievalCandidate {
  /** Share of the question's meaningful words that the entry contains, from 0 to 1. */
  coverage: number;
  /** The question is the entry's title or one of its aliases. */
  exact: boolean;
  /**
   * The owner's own words for the entry (title, aliases, keywords) match part of the question,
   * but another specific word of the question appears nowhere in the entry, as in "Did Morgan
   * study physics?" against an entry about studying computer science.
   */
  partial: boolean;
  /** The entry's category. */
  category: string;
}

/** What the lexical index finds in a question. */
export interface LexicalAnalysis {
  /** Entries containing any meaningful word of the question, in rank order. */
  candidates: LexicalCandidate[];
  /** Entities the question names, such as a project or employer. */
  entityIds: string[];
  /**
   * Names in the question that no entry contains, such as "Python" or "MIT": capitalized words
   * after the start of a sentence, words in capitals, and technical names such as C++.
   */
  unknownNames: string[];
  /**
   * Every meaningful word of the question is one common to most portfolio questions, such as
   * "work" or "project", so a match says little about which entry is meant.
   */
  genericOnly: boolean;
  /**
   * Entries in the categories the question asks about as a whole, as in "Tell me about Casey's
   * education": every meaningful word is generic or names a category. Empty otherwise.
   */
  categoryEntryIds: string[];
}

const FIELD_BOOSTS = {
  entityIds: 4,
  aliases: 3,
  title: 3,
  keywords: 2.5,
  category: 1.5,
  answer: 1,
  /** Portfolio concepts the entry's words name, such as availability or education. */
  concepts: 1,
};
const FIELDS = Object.keys(FIELD_BOOSTS) as (keyof typeof FIELD_BOOSTS)[];

const ENTITY_BOOST = 1.5;
/** How much a corrected spelling counts compared with an exact word. */
const APPROXIMATE_WEIGHT = 0.8;
/** How much a word counts when the entry has another word for the same portfolio concept. */
const RELATED_WEIGHT = 0.8;
/**
 * Words common to most portfolio questions. Together they count for little next to a specific
 * word, so "Python experience" is mainly about Python.
 */
const GENERIC_WEIGHT = 0.25;
const GENERIC_TERMS = new Set(
  [
    ...['app', 'application', 'background', 'build', 'built', 'company', 'create', 'develop'],
    ...['experience', 'framework', 'job', 'knowledge', 'language', 'made', 'project', 'role'],
    ...['skill', 'stack', 'tech', 'technology', 'tool', 'work', 'write', 'written'],
  ].map(stem),
);

interface IndexedEntry {
  entry: KnowledgeEntry;
  terms: Set<string>;
  /** Terms outside the answer text, where the owner chose them to describe the entry. */
  curatedTerms: Set<string>;
  /** Concept tokens of the portfolio concepts the entry names. */
  concepts: string[];
  questions: Set<string>;
}

/** A word of the question with the index terms it matches. */
interface ResolvedTerm {
  matches: string[];
  weight: number;
  generic: boolean;
  /** Token of the portfolio concept the word names, when some entry names it too. */
  concept?: string;
}

/** One idea in the question: a word, or several words naming a known entity. */
interface Unit {
  terms: ResolvedTerm[];
  /** Share of the question this idea accounts for, relative to the other units. */
  weight: number;
  generic: boolean;
  entityId?: string;
}

/** Finds entries by their words. Works offline, with no model, network or browser features. */
export class LexicalRetriever implements Retriever<LexicalCandidate> {
  private readonly index = new MiniSearch<KnowledgeEntry>({
    fields: FIELDS,
    tokenize: (text, field) => (field === 'concepts' ? text.split(' ') : contentTerms(text)),
    // "Node.js" is also found as "node".
    processTerm: (term) => (term.endsWith('.js') ? [term, term.slice(0, -3)] : term),
    extractField: (entry, field) =>
      field === 'concepts'
        ? (this.entries.get(entry.id)?.concepts.join(' ') ?? '')
        : entry[field as keyof KnowledgeEntry],
  });
  private readonly entries = new Map<string, IndexedEntry>();
  private readonly vocabulary = new Set<string>();
  private readonly nameTerms: ReadonlySet<string>;
  /** Entities named by several words, longest first. */
  private readonly entityPhrases: { entityId: string; terms: string[] }[];
  /** Each category's terms and entries. */
  private readonly categories = new Map<string, { terms: string[]; entryIds: string[] }>();
  /** Concept tokens that some entry names. */
  private readonly indexedConcepts = new Set<string>();
  /** Concepts with a generic member, such as "job": all their words count as generic. */
  private readonly genericConcepts: ReadonlySet<string>;

  /** @param related Portfolio concepts; `new Vocabulary([])` turns them off. */
  constructor(
    knowledgeBase: KnowledgeBase,
    private readonly related = new Vocabulary(),
  ) {
    this.genericConcepts = related.conceptsWhere((term) => GENERIC_TERMS.has(term));
    const entityTerms = new Map<string, string[]>();
    for (const entry of knowledgeBase.entries) {
      const curated = [entry.title, entry.category, ...entry.entityIds];
      curated.push(...entry.aliases, ...entry.keywords);
      const curatedTerms = new Set(curated.flatMap(indexTerms));
      const terms = new Set([...curatedTerms, ...indexTerms(entry.answer)]);
      for (const term of terms) this.vocabulary.add(term);
      // Each text separately, so that a phrase cannot span a title and a keyword.
      const curatedConcepts = curated.flatMap((text) => [...related.concepts(contentTerms(text))]);
      const concepts = new Set([
        ...curatedConcepts,
        ...related.concepts(contentTerms(entry.answer)),
      ]);
      for (const concept of curatedConcepts) curatedTerms.add(concept);
      for (const concept of concepts) {
        terms.add(concept);
        this.indexedConcepts.add(concept);
      }
      const questions = new Set([entry.title, ...entry.aliases].map(questionKey));
      this.entries.set(entry.id, {
        entry,
        terms,
        curatedTerms,
        concepts: [...concepts].sort(),
        questions,
      });
      for (const id of entry.entityIds) entityTerms.set(id, contentTerms(id));
      const category = this.categories.get(entry.category);
      if (category) category.entryIds.push(entry.id);
      else
        this.categories.set(entry.category, {
          terms: contentTerms(entry.category),
          entryIds: [entry.id],
        });
    }
    this.index.addAll(knowledgeBase.entries);

    const allEntityTerms = new Set([...entityTerms.values()].flat());
    this.nameTerms = new Set(
      contentTerms(knowledgeBase.profile.displayName).filter((term) => !allEntityTerms.has(term)),
    );
    this.entityPhrases = [...entityTerms]
      .filter(([, terms]) => terms.length > 0)
      .map(([entityId, terms]) => ({ entityId, terms }))
      .sort((a, b) => b.terms.length - a.terms.length || compareIds(a.entityId, b.entityId));
  }

  retrieve(query: string): Promise<LexicalCandidate[]> {
    return Promise.resolve(this.analyze(query).candidates);
  }

  /** Ranks entries for a question and reports what the question names. */
  analyze(query: string): LexicalAnalysis {
    const key = questionKey(query);
    if (!key) {
      return {
        candidates: [],
        entityIds: [],
        unknownNames: [],
        genericOnly: false,
        categoryEntryIds: [],
      };
    }
    const units = this.groupEntities(this.resolve(query));
    const entityIds = [
      ...new Set(units.flatMap(({ entityId }) => (entityId === undefined ? [] : [entityId]))),
    ];
    return {
      candidates: this.search(key, units),
      entityIds,
      unknownNames: this.unknownNames(query),
      genericOnly: units.length > 0 && units.every(({ generic }) => generic),
      categoryEntryIds: this.categoryEntries(units),
    };
  }

  /** Entries of the categories a question names, when it names nothing more specific. */
  private categoryEntries(units: readonly Unit[]): string[] {
    const named = [...this.categories.values()].filter(({ terms }) =>
      units.some((unit) => terms.length > 0 && terms.every((term) => coversTerm(unit, term))),
    );
    if (named.length === 0) return [];
    const namesCategory = (unit: Unit) =>
      named.some(({ terms }) => terms.every((term) => coversTerm(unit, term)));
    const onlyCategories = units.every((unit) => unit.generic || namesCategory(unit));
    return onlyCategories ? named.flatMap(({ entryIds }) => entryIds) : [];
  }

  private search(key: string, units: readonly Unit[]): LexicalCandidate[] {
    const relevance = this.relevance(units);
    const totalWeight = sum(units.map(({ weight }) => weight));

    const candidates: LexicalCandidate[] = [];
    for (const [entryId, indexed] of this.entries) {
      const exact = indexed.questions.has(key);
      const covered = sum(units.map((unit) => coveredWeight(unit, indexed)));
      if (!exact && covered === 0) continue;
      const coverage = exact ? 1 : covered / totalWeight;
      const namesEntity = units.some(
        ({ entityId }) => entityId !== undefined && indexed.entry.entityIds.includes(entityId),
      );
      const score = (relevance.get(entryId) ?? 0) * coverage * (namesEntity ? ENTITY_BOOST : 1);
      const specific = units.filter(({ generic }) => !generic);
      const partial =
        specific.some((unit) => coversLiterally(unit, indexed.curatedTerms)) &&
        specific.some((unit) => !covers(unit, indexed.terms));
      // Rounding keeps floating-point noise from deciding ties.
      candidates.push({
        entryId,
        score: round(score),
        coverage: round(coverage),
        exact,
        partial,
        category: indexed.entry.category,
      });
    }
    return candidates.sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) || b.score - a.score || compareIds(a.entryId, b.entryId),
    );
  }

  /**
   * Matches each meaningful word of the question to the index, correcting small typos, and notes
   * the portfolio concept it names, if an entry names it too.
   */
  private resolve(query: string): ResolvedTerm[] {
    const terms = contentTerms(query).filter((term) => !this.nameTerms.has(term));
    const concepts = this.related.find(terms);
    const resolved: ResolvedTerm[] = [];
    const seen = new Set<string>();
    for (const [position, term] of terms.entries()) {
      if (seen.has(term)) continue;
      seen.add(term);
      const found = concepts[position];
      const concept = found !== undefined && this.indexedConcepts.has(found) ? found : undefined;
      const generic =
        GENERIC_TERMS.has(term) || (concept !== undefined && this.genericConcepts.has(concept));
      const related = concept === undefined ? {} : { concept };
      const exact = this.exactMatch(term);
      if (exact !== undefined) {
        resolved.push({ matches: [exact], weight: 1, generic, ...related });
        continue;
      }
      const matches = this.approximateMatches(term);
      // Checked last, so that a real word in the index wins over a mistyped filler.
      if (matches.length === 0 && concept === undefined && isMistypedFiller(term)) continue;
      resolved.push({ matches, weight: APPROXIMATE_WEIGHT, generic, ...related });
    }
    return resolved;
  }

  /** Finds names in the question that no entry contains. See `LexicalAnalysis.unknownNames`. */
  private unknownNames(query: string): string[] {
    const names = new Set<string>();
    for (const { 0: word, index } of query.matchAll(/[\p{L}\p{N}][\p{L}\p{N}.+#'’-]*/gu)) {
      const sentenceStart = /(?:^|[.!?:]\s*)$/u.test(query.slice(0, index).trimEnd());
      const isName =
        (!sentenceStart && /^\p{Lu}/u.test(word)) ||
        /^\p{Lu}{2,}$/u.test(word) ||
        /[\p{N}+#]/u.test(word);
      if (!isName) continue;
      for (const { term, filler } of tokenize(word)) {
        if (filler || this.nameTerms.has(term) || GENERIC_TERMS.has(term)) continue;
        if (this.exactMatch(term) !== undefined || this.approximateMatches(term).length > 0)
          continue;
        const concept = this.related.conceptOf(term);
        if (concept !== undefined && this.indexedConcepts.has(concept)) continue;
        names.add(term);
      }
    }
    return [...names];
  }

  private exactMatch(term: string): string | undefined {
    if (this.vocabulary.has(term)) return term;
    // "React.js" may be written as "React" in the knowledge base.
    const library = term.endsWith('.js') ? term.slice(0, -3) : term;
    return this.vocabulary.has(library) ? library : undefined;
  }

  /**
   * Finds near spellings, strictly enough to keep different words apart: "Java" must not match
   * "JavaScript", nor "React" match "reach". Short words and technical names are never approximated.
   */
  private approximateMatches(term: string): string[] {
    if (!/^[a-z]{5,}$/.test(term)) return [];
    const find = (options: { fuzzy?: number; prefix?: boolean }) =>
      this.index
        .search({ queries: [term], tokenize: (text) => [text], ...options })
        .flatMap((result) => result.terms)
        .filter((match) => match[0] === term[0]);

    const isLong = term.length >= 8;
    const matches = [
      // In a shorter word, one replaced letter usually makes a different word.
      ...find({ fuzzy: isLong ? 2 : 1 }).filter((match) => isLong || match.length !== term.length),
      ...find({ fuzzy: 2 }).filter((match) => hasSameLetters(match, term)),
      ...find({ prefix: true }).filter((match) => term.length >= match.length * 0.75),
    ];
    return [...new Set(matches)].sort();
  }

  /** Counts an entity's name as one idea, so that a long name cannot outweigh the question. */
  private groupEntities(terms: readonly ResolvedTerm[]): Unit[] {
    const units: Unit[] = [];
    const genericCount = terms.filter(({ generic }) => generic).length;
    let position = 0;
    while (position < terms.length) {
      const phrase = this.entityPhrases.find((candidate) =>
        candidate.terms.every((term, offset) => terms[position + offset]?.matches.includes(term)),
      );
      const length = phrase?.terms.length ?? 1;
      const unitTerms = terms.slice(position, position + length);
      const generic = !phrase && unitTerms.every((term) => term.generic);
      units.push({
        terms: unitTerms,
        weight: generic ? GENERIC_WEIGHT / genericCount : 1,
        generic,
        ...(phrase && { entityId: phrase.entityId }),
      });
      position += length;
    }
    return units;
  }

  private relevance(units: readonly Unit[]): Map<string, number> {
    const terms = units.flatMap((unit) => unit.terms);
    const weights = new Map(
      terms.flatMap(({ matches, weight }) => matches.map((match) => [match, weight] as const)),
    );
    for (const { concept } of terms)
      if (concept !== undefined) weights.set(concept, RELATED_WEIGHT);
    const results = this.index.search(
      { queries: [...weights.keys()] },
      {
        boost: FIELD_BOOSTS,
        tokenize: (text) => [text],
        processTerm: (term) => term,
        boostTerm: (term) => weights.get(term) ?? 1,
      },
    );
    return new Map(results.map(({ id, score }) => [id as string, score]));
  }
}

function contentTerms(text: string): string[] {
  return tokenize(text)
    .filter(({ filler }) => !filler)
    .map(({ term }) => term);
}

function indexTerms(text: string): string[] {
  return contentTerms(text).flatMap((term) =>
    term.endsWith('.js') ? [term, term.slice(0, -3)] : [term],
  );
}

/** Identifies a question regardless of case, punctuation and word endings. */
function questionKey(text: string): string {
  return tokenize(text)
    .map(({ term }) => term)
    .join(' ');
}

function coveredWeight(unit: Unit, { terms, curatedTerms }: IndexedEntry): number {
  // A generic word that merely appears in an answer says little about what the entry covers.
  const available = unit.generic ? curatedTerms : terms;
  return unit.weight * Math.min(...unit.terms.map((term) => termWeight(term, available)));
}

/** How much an entry with these terms covers a word of the question: 0 when it does not. */
function termWeight({ matches, weight, concept }: ResolvedTerm, terms: ReadonlySet<string>) {
  if (matches.some((match) => terms.has(match))) return weight;
  return concept !== undefined && terms.has(concept) ? RELATED_WEIGHT : 0;
}

function coversTerm(unit: Unit, term: string): boolean {
  return unit.terms.some(({ matches }) => matches.includes(term));
}

/**
 * Whether the entry has the question's own words, not only related ones. Used for `partial`, so
 * that the portfolio vocabulary adds lexical matches without adding reasons to ignore semantic
 * search.
 */
function coversLiterally(unit: Unit, terms: ReadonlySet<string>): boolean {
  return unit.terms.every(({ matches }) => matches.some((match) => terms.has(match)));
}

function covers(unit: Unit, terms: ReadonlySet<string>): boolean {
  return unit.terms.every((term) => termWeight(term, terms) > 0);
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
