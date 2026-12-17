# Knowledge base and compiler

**Implementation:** issue #3; semantic extensions #5.

## Authoring contract
Use versioned JSON containing public, owner-approved facts only. Store the owner's real profile in the consuming website, not the reusable engine. Each entry should answer a focused intent in plain text, with enough context to stand alone.

Illustrative schema (field names subject to implementation; update this example after #3):
```json
{
  "schemaVersion": 1,
  "profile": { "displayName": "Morgan Example", "locale": "en" },
  "suggestedQuestions": ["What projects has Morgan built?"],
  "entries": [{
    "id": "project-demo",
    "title": "Example project",
    "answer": "Morgan built a fictional task organizer using TypeScript.",
    "category": "projects",
    "entityIds": ["task-organizer"],
    "aliases": ["What did Morgan build?", "Tell me about the task organizer"],
    "keywords": ["TypeScript", "project", "task organizer"],
    "sources": [{ "label": "Project details", "url": "https://example.com/projects/task-organizer" }],
    "relatedIds": []
  }]
}
```
Include focused entries for experience, education, skills, projects and public contact methods as appropriate. Distinguish academic, personal and professional use; distinguish shipped from planned features. Do not infer years, proficiency, credentials or employment details. Write explicit answers for negative facts only when verified. Use stable IDs and avoid contradictory duplicate facts.

## Validation
Reject invalid schema versions, wrong types, blank required fields, duplicate IDs, unresolved related-entry references, unsafe URL schemes, and excessive payload sizes. Validate on build and before use at runtime. URLs may be approved absolute HTTPS (or explicitly supported same-origin relative paths); never javascript:, data: or executable HTML. Document exact limits and relative URL policy with tests. Error messages identify fields/entries without dumping private input.

## Build CLI
Node-only commands (names TBD): validate, compile and prepare assets/index. Compilation outputs canonical records and a versioned manifest with stable ordering, content hash and schema compatibility. Semantic compilation adds model identity/revision, dtype, pooling/normalization, dimensions, vector mapping and artifact hashes. Identical inputs/settings produce deterministic record artifacts; define floating-point reproducibility tolerance for embeddings. Fail mismatched/stale index rather than pairing vectors with changed records. Keep build-time dependencies separate from browser entry points.

## Content workflow
1. Edit approved JSON or deterministically derive records from current public structured content.
2. Validate and review entries, source links and question variants.
3. Compile and regenerate embeddings whenever relevant content/model settings change.
4. Deploy matching versioned data and assets together; test typical and unsupported questions.

No runtime fetching of live résumés, scraping, private records or PDF parsing. Anyone can read delivered data and vectors. See [privacy](privacy-security.md).
