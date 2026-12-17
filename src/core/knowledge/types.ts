/** The knowledge base format version this library reads and writes. */
export const KNOWLEDGE_BASE_SCHEMA_VERSION = 1;

export interface KnowledgeSource {
  label: string;
  /** Absolute HTTPS URL, or a path on the same site starting with a single "/". */
  url: string;
}

export interface KnowledgeEntry {
  /** Stable identifier, unique within the knowledge base. */
  id: string;
  title: string;
  /** Approved answer, shown to visitors as plain text. */
  answer: string;
  category: string;
  /** Projects, employers or topics this entry is about. */
  entityIds: string[];
  /** Other ways a visitor might ask for this entry. */
  aliases: string[];
  keywords: string[];
  sources: KnowledgeSource[];
  /** IDs of other entries in the same knowledge base. */
  relatedIds: string[];
}

/** A validated knowledge base. Optional lists missing from the source are empty. */
export interface KnowledgeBase {
  schemaVersion: typeof KNOWLEDGE_BASE_SCHEMA_VERSION;
  profile: {
    displayName: string;
    /** BCP 47 language tag. */
    locale: string;
  };
  suggestedQuestions: string[];
  entries: KnowledgeEntry[];
}
