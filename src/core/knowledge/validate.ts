import { KNOWLEDGE_BASE_LIMITS as LIMITS } from './limits.js';
import {
  KNOWLEDGE_BASE_SCHEMA_VERSION,
  type KnowledgeBase,
  type KnowledgeEntry,
  type KnowledgeSource,
} from './types.js';
import { isSafeSourceUrl } from './url.js';

export interface KnowledgeBaseIssue {
  /** Location of the problem, such as `entries[2].sources[0].url`. Empty for the whole document. */
  path: string;
  /** What is wrong and how to fix it. Never quotes a value from the knowledge base. */
  message: string;
  /** ID of the entry containing the problem, if it has a valid one. */
  entryId?: string;
}

export type KnowledgeBaseValidation =
  { ok: true; knowledgeBase: KnowledgeBase } | { ok: false; issues: KnowledgeBaseIssue[] };

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FIELD_NAME_PATTERN = /^[\w$-]{1,40}$/;
// Control characters and lone surrogates.
const INVALID_CHARACTERS = /[\p{Cc}\p{Cs}]/u;
// Recognizes markup without rejecting technical text such as "List<String>" or "a < b".
const HTML_PATTERN =
  /<\/[a-z]|<!--|<!doctype|<[a-z][\w-]*\s+[\w:-]+\s*=|<(?:script|style|iframe|img|svg|br|hr)\b/i;

/**
 * Checks untrusted data against the knowledge base format. On success, returns a normalized copy
 * with surrounding whitespace removed and missing optional lists filled in.
 */
export function validateKnowledgeBase(input: unknown): KnowledgeBaseValidation {
  const validator = new Validator();
  const knowledgeBase = validator.knowledgeBase(input);
  return knowledgeBase && validator.issues.length === 0
    ? { ok: true, knowledgeBase }
    : { ok: false, issues: validator.issues };
}

/**
 * Collects every problem instead of stopping at the first. Read methods return an empty value
 * after reporting a problem, so the result is meaningful only when there are no issues.
 */
class Validator {
  readonly issues: KnowledgeBaseIssue[] = [];
  private characters = 0;
  private entryId: string | undefined;

  knowledgeBase(input: unknown): KnowledgeBase | undefined {
    if (!isObject(input)) {
      this.report('', 'Must be an object.');
      return undefined;
    }
    // Another version may have different rules, so checking further would only mislead.
    if (input.schemaVersion !== KNOWLEDGE_BASE_SCHEMA_VERSION) {
      this.report(
        'schemaVersion',
        `Unsupported or missing schema version. This library supports version ${String(KNOWLEDGE_BASE_SCHEMA_VERSION)}.`,
      );
      return undefined;
    }

    const root = this.object(input, '', [
      'schemaVersion',
      'profile',
      'suggestedQuestions',
      'entries',
    ]);
    const knowledgeBase: KnowledgeBase = {
      schemaVersion: KNOWLEDGE_BASE_SCHEMA_VERSION,
      profile: this.profile(root?.profile),
      suggestedQuestions: this.textList(
        root?.suggestedQuestions,
        'suggestedQuestions',
        LIMITS.suggestedQuestions,
        LIMITS.questionLength,
      ),
      entries: this.entries(root?.entries),
    };
    if (this.characters > LIMITS.totalCharacters) {
      this.report(
        '',
        `Has more than ${String(LIMITS.totalCharacters)} characters of text in total. Shorten or remove entries.`,
      );
    }
    return knowledgeBase;
  }

  private profile(value: unknown): KnowledgeBase['profile'] {
    const fields = this.object(value, 'profile', ['displayName', 'locale']);
    if (!fields) return { displayName: '', locale: '' };
    return {
      displayName: this.text(fields.displayName, 'profile.displayName', LIMITS.displayNameLength),
      locale: this.locale(fields.locale, 'profile.locale'),
    };
  }

  private entries(value: unknown): KnowledgeEntry[] {
    if (value === undefined || (Array.isArray(value) && value.length === 0)) {
      this.report('entries', 'Add at least one entry.');
      return [];
    }
    const entries = this.list(value, 'entries', LIMITS.entries, (item, path) =>
      this.entry(item, path),
    );
    this.checkEntryReferences(entries);
    return entries;
  }

  private checkEntryReferences(entries: readonly KnowledgeEntry[]): void {
    const firstIndexById = new Map<string, number>();
    entries.forEach(({ id }, index) => {
      if (!id) return;
      const first = firstIndexById.get(id);
      if (first === undefined) {
        firstIndexById.set(id, index);
        return;
      }
      this.entryId = id;
      this.report(
        `entries[${String(index)}].id`,
        `Duplicate ID, already used by entries[${String(first)}]. Give each entry its own ID.`,
      );
    });

    entries.forEach((entry, index) => {
      this.entryId = entry.id || undefined;
      entry.relatedIds.forEach((relatedId, relatedIndex) => {
        if (!relatedId) return;
        const path = `entries[${String(index)}].relatedIds[${String(relatedIndex)}]`;
        if (relatedId === entry.id) {
          this.report(path, 'An entry cannot be related to itself.');
        } else if (!firstIndexById.has(relatedId)) {
          this.report(path, 'No entry has this ID. Correct or remove it.');
        }
      });
    });
    this.entryId = undefined;
  }

  private entry(value: unknown, path: string): KnowledgeEntry {
    const fields = this.object(value, path, [
      'id',
      'title',
      'answer',
      'category',
      'entityIds',
      'aliases',
      'keywords',
      'sources',
      'relatedIds',
    ]);
    if (!fields) {
      return {
        id: '',
        title: '',
        answer: '',
        category: '',
        entityIds: [],
        aliases: [],
        keywords: [],
        sources: [],
        relatedIds: [],
      };
    }

    const id = this.id(fields.id, `${path}.id`);
    this.entryId = id || undefined;
    const entry: KnowledgeEntry = {
      id,
      title: this.text(fields.title, `${path}.title`, LIMITS.titleLength),
      answer: this.text(fields.answer, `${path}.answer`, LIMITS.answerLength, true),
      category: this.id(fields.category, `${path}.category`),
      entityIds: this.idList(fields.entityIds, `${path}.entityIds`, LIMITS.entityIdsPerEntry),
      aliases: this.textList(
        fields.aliases,
        `${path}.aliases`,
        LIMITS.aliasesPerEntry,
        LIMITS.questionLength,
      ),
      keywords: this.textList(
        fields.keywords,
        `${path}.keywords`,
        LIMITS.keywordsPerEntry,
        LIMITS.keywordLength,
      ),
      sources: this.list(fields.sources, `${path}.sources`, LIMITS.sourcesPerEntry, (item, at) =>
        this.source(item, at),
      ),
      relatedIds: this.idList(fields.relatedIds, `${path}.relatedIds`, LIMITS.relatedIdsPerEntry),
    };
    this.entryId = undefined;
    return entry;
  }

  private source(value: unknown, path: string): KnowledgeSource {
    const fields = this.object(value, path, ['label', 'url']);
    if (!fields) return { label: '', url: '' };
    const label = this.text(fields.label, `${path}.label`, LIMITS.sourceLabelLength);
    const url = this.string(fields.url, `${path}.url`, LIMITS.urlLength);
    if (url && !isSafeSourceUrl(url)) {
      this.report(
        `${path}.url`,
        'Use an absolute https:// URL, or a path on the same site starting with a single "/". Spaces, backslashes and sign-in details are not allowed.',
      );
    }
    return { label, url };
  }

  private locale(value: unknown, path: string): string {
    const locale = this.string(value, path, LIMITS.idLength);
    if (!locale) return '';
    try {
      return Intl.getCanonicalLocales(locale)[0] ?? '';
    } catch {
      this.report(path, 'Use a language tag such as "en" or "en-US".');
      return '';
    }
  }

  private id(value: unknown, path: string): string {
    const id = this.string(value, path, LIMITS.idLength);
    if (id && !ID_PATTERN.test(id)) {
      this.report(path, 'Use only lowercase letters and digits, with single hyphens between them.');
      return '';
    }
    return id;
  }

  private idList(value: unknown, path: string, maxItems: number): string[] {
    const ids = this.list(value, path, maxItems, (item, at) => this.id(item, at));
    this.checkRepeats(ids, path);
    return ids;
  }

  private textList(value: unknown, path: string, maxItems: number, maxLength: number): string[] {
    const texts = this.list(value, path, maxItems, (item, at) => this.text(item, at, maxLength));
    this.checkRepeats(texts, path);
    return texts;
  }

  private checkRepeats(items: readonly string[], path: string): void {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (item && seen.has(item)) {
        this.report(`${path}[${String(index)}]`, 'Repeats an earlier item. Remove it.');
      }
      seen.add(item);
    });
  }

  /** Reads plain text that is shown to visitors or used for matching. */
  private text(value: unknown, path: string, maxLength: number, multiline = false): string {
    const text = this.string(value, path, maxLength).replaceAll('\r\n', '\n');
    if (INVALID_CHARACTERS.test(multiline ? text.replace(/[\n\t]/g, ' ') : text)) {
      this.report(
        path,
        multiline
          ? 'Contains control or invalid characters. Remove them.'
          : 'Must be a single line without control or invalid characters.',
      );
    }
    if (HTML_PATTERN.test(text)) {
      this.report(path, 'Contains HTML. Use plain text, and put links in "sources".');
    }
    return text;
  }

  /** Reads a required, nonblank string and removes surrounding whitespace. */
  private string(value: unknown, path: string, maxLength: number): string {
    if (value === undefined) {
      this.report(path, 'Required field is missing.');
      return '';
    }
    if (typeof value !== 'string') {
      this.report(path, 'Must be a string.');
      return '';
    }
    this.characters += value.length;
    // Code points never outnumber code units, so most strings need no second count.
    if (value.length > maxLength && Array.from(value).length > maxLength) {
      this.report(path, `Must be at most ${String(maxLength)} characters.`);
      return '';
    }
    const trimmed = value.trim();
    if (!trimmed) this.report(path, 'Must not be blank.');
    return trimmed;
  }

  /** Reads an optional list. A missing list is empty. */
  private list<T>(
    value: unknown,
    path: string,
    maxItems: number,
    readItem: (item: unknown, path: string) => T,
  ): T[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      this.report(path, 'Must be a list.');
      return [];
    }
    if (value.length > maxItems) {
      this.report(path, `Must have at most ${String(maxItems)} items.`);
      return [];
    }
    return Array.from(value as unknown[], (item, index) =>
      readItem(item, `${path}[${String(index)}]`),
    );
  }

  private object<Field extends string>(
    value: unknown,
    path: string,
    fields: readonly Field[],
  ): Partial<Record<Field, unknown>> | undefined {
    if (value === undefined) {
      this.report(path, 'Required field is missing.');
      return undefined;
    }
    if (!isObject(value)) {
      this.report(path, 'Must be an object.');
      return undefined;
    }
    const allowed = new Set<string>(fields);
    const unknownFields = Object.keys(value).filter((key) => !allowed.has(key));
    if (unknownFields.length > 0) {
      const names = unknownFields.filter((key) => FIELD_NAME_PATTERN.test(key)).slice(0, 5);
      const label = names.length > 0 ? ` (${names.join(', ')})` : '';
      this.report(path, `Has unknown fields${label}. Allowed fields: ${fields.join(', ')}.`);
    }
    return value as Partial<Record<Field, unknown>>;
  }

  private report(path: string, message: string): void {
    const { entryId } = this;
    this.issues.push(entryId === undefined ? { path, message } : { path, message, entryId });
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
