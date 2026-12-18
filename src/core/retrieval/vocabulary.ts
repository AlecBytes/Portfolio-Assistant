import { tokenize } from './text.js';

/** Words and phrases that name one portfolio concept. */
export interface ConceptGroup {
  /** Lowercase letters and hyphens; becomes the concept's index token. */
  id: string;
  /** Words or phrases with the same meaning in a portfolio, in any order. */
  members: readonly string[];
}

/**
 * Concepts common to portfolios and resumes, so that a question can use other words than the
 * owner did: "Is Casey available for hire?" against an entry that says "open to new roles" with
 * the keyword "hiring". See ADR 0012.
 *
 * Rules for members:
 * - Only words that mean the same thing in a portfolio. Never kinds of the same thing: "bachelor"
 *   and "master" both name a degree, but one must not answer a question about the other.
 * - No word with a common second meaning in technical portfolios, such as "recognition" (image
 *   recognition), "present" (current) or "license" (software license).
 * - No names of people, organizations, products or places.
 * - Words the engine ignores, such as "talk", "use" or "know", cannot be members.
 */
export const PORTFOLIO_CONCEPTS: readonly ConceptGroup[] = [
  // Work and roles.
  { id: 'availability', members: ['available', 'availability', 'hire', 'hiring', 'open to work'] },
  { id: 'employer', members: ['employer', 'company', 'firm', 'workplace'] },
  { id: 'position', members: ['position', 'role', 'job', 'occupation', 'career'] },
  {
    id: 'freelance',
    members: ['freelance', 'freelancer', 'freelancing', 'contractor', 'consultant', 'consulting'],
  },
  { id: 'internship', members: ['intern', 'internship'] },
  { id: 'remote', members: ['remote', 'remotely', 'telecommute', 'wfh'] },
  { id: 'relocation', members: ['relocate', 'relocation', 'relocating'] },
  {
    id: 'leadership',
    members: ['lead', 'led', 'leader', 'leadership', 'manage', 'manager', 'management'],
  },
  {
    id: 'mentoring',
    members: ['mentor', 'mentoring', 'mentorship', 'coach', 'coaching', 'tutor', 'tutoring'],
  },
  { id: 'volunteering', members: ['volunteer', 'volunteering', 'pro bono'] },
  {
    id: 'contribution',
    members: ['contribute', 'contributed', 'contribution', 'contributor'],
  },

  // Education and recognition.
  {
    id: 'education',
    members: [
      ...['education', 'educated', 'school', 'schooling', 'college', 'university', 'study'],
      ...['major', 'majored', 'degree', 'graduate', 'graduated', 'alma mater', 'academic'],
    ],
  },
  {
    id: 'certification',
    members: ['certification', 'certificate', 'certified', 'credential', 'accreditation'],
  },
  { id: 'award', members: ['award', 'awarded', 'prize', 'honor', 'honour', 'accolade'] },
  { id: 'achievement', members: ['achievement', 'accomplishment'] },

  // Speaking and writing.
  {
    id: 'talks',
    members: [
      ...['presentation', 'conference', 'meetup', 'keynote', 'lecture', 'webinar', 'speaker'],
      'public speaking',
    ],
  },
  { id: 'writing', members: ['article', 'blog', 'blogging', 'blogger', 'essay', 'newsletter'] },
  { id: 'publication', members: ['publication', 'publish', 'published', 'paper', 'journal'] },

  // About the person.
  { id: 'contact', members: ['contact', 'email', 'mail', 'reach', 'message'] },
  { id: 'resume', members: ['resume', 'cv', 'curriculum vitae'] },
  { id: 'location', members: ['location', 'located', 'based', 'hometown', 'city'] },
  { id: 'hobby', members: ['hobby', 'pastime', 'leisure', 'free time', 'spare time'] },
  { id: 'goal', members: ['goal', 'aspiration', 'ambition'] },
  { id: 'bio', members: ['bio', 'biography'] },
  { id: 'reference', members: ['reference', 'testimonial', 'endorsement'] },

  // Common abbreviations and spellings in software portfolios.
  { id: 'website', members: ['website', 'site', 'webpage', 'web page', 'web site'] },
  { id: 'open-source', members: ['open source', 'oss'] },
  { id: 'frontend', members: ['frontend', 'front end', 'ui', 'user interface'] },
  { id: 'backend', members: ['backend', 'back end', 'server side'] },
  { id: 'full-stack', members: ['fullstack', 'full stack'] },
  { id: 'database', members: ['database', 'db', 'datastore', 'data store'] },
  { id: 'machine-learning', members: ['ml', 'machine learning'] },
  { id: 'artificial-intelligence', members: ['ai', 'artificial intelligence'] },
  { id: 'user-experience', members: ['ux', 'user experience'] },
  { id: 'continuous-integration', members: ['ci', 'continuous integration'] },
  { id: 'continuous-delivery', members: ['continuous delivery', 'continuous deployment'] },
  { id: 'quality-assurance', members: ['qa', 'quality assurance'] },
  { id: 'infrastructure-as-code', members: ['iac', 'infrastructure as code'] },
];

interface Phrase {
  concept: string;
  terms: readonly string[];
}

/** Finds the portfolio concepts that words name. Works on the engine's normalized terms. */
export class Vocabulary {
  /** Members as normalized terms, longest first. */
  private readonly phrases: Phrase[] = [];
  private readonly single = new Map<string, string>();

  constructor(groups: readonly ConceptGroup[] = PORTFOLIO_CONCEPTS) {
    const owners = new Map<string, string>();
    for (const { id, members } of groups) {
      if (!/^[a-z]+(?:-[a-z]+)*$/.test(id)) throw new Error(`Invalid concept id "${id}".`);
      const concept = conceptToken(id);
      for (const member of members) {
        const terms = tokenize(member)
          .filter((token) => !token.filler)
          .map(({ term }) => term);
        if (terms.length === 0)
          throw new Error(`"${member}" in concept "${id}" has only words the engine ignores.`);
        const key = terms.join(' ');
        const owner = owners.get(key);
        if (owner === concept) continue;
        if (owner) throw new Error(`"${member}" is in concepts "${owner}" and "${concept}".`);
        owners.set(key, concept);
        this.phrases.push({ concept, terms });
        if (terms.length === 1) this.single.set(key, concept);
      }
    }
    this.phrases.sort((a, b) => b.terms.length - a.terms.length);
  }

  /** The concept each term belongs to, if any; a phrase gives its concept to each of its words. */
  find(terms: readonly string[]): (string | undefined)[] {
    const found: (string | undefined)[] = terms.map(() => undefined);
    let position = 0;
    while (position < terms.length) {
      const phrase = this.phrases.find(({ terms: phraseTerms }) =>
        phraseTerms.every((term, offset) => terms[position + offset] === term),
      );
      const length = phrase?.terms.length ?? 1;
      if (phrase) found.fill(phrase.concept, position, position + length);
      position += length;
    }
    return found;
  }

  /** Every concept the terms name. */
  concepts(terms: readonly string[]): Set<string> {
    return new Set(this.find(terms).filter((concept) => concept !== undefined));
  }

  /** The concept of one word, if it is a member by itself. */
  conceptOf(term: string): string | undefined {
    return this.single.get(term);
  }

  /** Concepts with a single-word member for which the predicate holds. */
  conceptsWhere(predicate: (term: string) => boolean): Set<string> {
    return new Set([...this.single].filter(([term]) => predicate(term)).map(([, c]) => c));
  }
}

/** The index token of a concept. Ordinary words never contain "@", so the two cannot collide. */
export function conceptToken(id: string): string {
  return `@${id}`;
}
