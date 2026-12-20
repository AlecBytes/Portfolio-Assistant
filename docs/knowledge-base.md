# Knowledge base and compiler

**Implementation:** the format, validation and commands (issue #3), and embeddings for [semantic search](semantic-search.md) (issue #5), are in place.

> **Everything in a knowledge base is public.** Any visitor can read the deployed files, including entries the assistant never shows. Include only facts you would publish on the website itself.

## Authoring contract
Use versioned JSON containing public, owner-approved facts only. Store the owner's real profile in the consuming website, not the reusable engine. Each entry should answer a focused intent in plain text, with enough context to stand alone.

```json
{
  "schemaVersion": 1,
  "profile": { "displayName": "Morgan Example", "locale": "en" },
  "suggestedQuestions": ["What projects has Morgan built?"],
  "entries": [{
    "id": "project-task-organizer",
    "title": "Task Organizer",
    "answer": "Morgan built Task Organizer, a web app for planning a week of tasks, using TypeScript.",
    "category": "projects",
    "entityIds": ["task-organizer"],
    "aliases": ["What is Task Organizer?", "What is Task Organizer built with?"],
    "keywords": ["TypeScript", "web app"],
    "sources": [{ "label": "Project details", "url": "https://example.com/projects/task-organizer" }],
    "relatedIds": []
  }]
}
```
[examples/demo/knowledge-base.json](../examples/demo/knowledge-base.json) is a complete fictional example.

| Field | Required | Contents |
|---|---|---|
| `schemaVersion` | Yes | `1` |
| `profile.displayName` | Yes | Name of the person the knowledge base is about |
| `profile.locale` | Yes | Language tag, such as `en` or `en-US` |
| `suggestedQuestions` | No | Questions to offer visitors |
| `entries[].id` | Yes | Unique and stable; keep it when editing the entry |
| `entries[].title` | Yes | Short name for the entry |
| `entries[].answer` | Yes | Approved answer, shown as written. May contain line breaks |
| `entries[].category` | Yes | Group such as `experience`, `education`, `skills`, `projects` or `contact`. Any ID is allowed |
| `entries[].entityIds` | No | Projects, employers or topics the entry is about |
| `entries[].aliases` | No | Other ways to ask for the entry |
| `entries[].keywords` | No | Terms that should match the entry |
| `entries[].sources` | No | Links supporting the answer, each with a `label` and `url` |
| `entries[].relatedIds` | No | IDs of other entries |

IDs, categories and entity IDs use lowercase letters and digits, with single hyphens between them.

Include focused entries for experience, education, skills, projects and public contact methods as appropriate. Distinguish academic, personal and professional use; distinguish shipped from planned features. Do not infer years, proficiency, credentials or employment details. Write explicit answers for negative facts only when verified. Use stable IDs and avoid contradictory duplicate facts.

### Starting from a résumé
Do this once while writing the knowledge base; nothing reads the résumé at build time or runtime. Write one entry per job, degree, project and skill group. Rewrite each bullet as a sentence that makes sense alone and names its subject, add the questions a visitor would ask, and link to a public page that supports it. Leave out private details such as a home address, phone number or confidential employer information. The owner approves each answer before it is committed.

## Validation
`validateKnowledgeBase(data)` from the headless core checks data in any environment. The commands below use the same check, and code that loads a knowledge base at runtime must call it before use. It returns either a normalized copy or a list of issues, each with a field path, a message and the entry ID when known. Messages never quote values from the data.

It rejects unsupported schema versions, wrong types, missing or blank required fields, unknown fields, duplicate IDs, related IDs that do not exist or refer to the same entry, repeated list items, HTML, control characters, unsafe URLs and excessive sizes.

- **Text** is plain text. Technical text such as `List<String>` is accepted. HTML detection only catches authoring mistakes: user interfaces must still render answers as text, never as HTML.
- **URLs** are absolute `https://` addresses, or paths on the same site starting with a single `/`. Other schemes (including `http:`, `mailto:`, `javascript:` and `data:`), `//host` addresses, relative paths such as `../page`, sign-in details, spaces and backslashes are rejected. Write international domain names in their `xn--` form. Link to a contact page instead of an email address.

| Limit | Value |
|---|---|
| Entries | 500 |
| Text in total | 500,000 characters |
| Answer | 2,000 characters |
| Title, alias or suggested question | 200 characters |
| Display name or source label | 100 characters |
| ID or locale | 64 characters |
| Keyword | 60 characters |
| URL | 2,048 characters |
| Aliases or keywords per entry | 50 each |
| Entity IDs or related IDs per entry | 20 each |
| Sources per entry | 10 |
| Suggested questions | 10 |
| Source file read by the commands | 4 MB |

The limits are exported as `KNOWLEDGE_BASE_LIMITS`.

## Build CLI
```sh
portfolio-assistant validate knowledge-base.json
portfolio-assistant compile knowledge-base.json --out public/assistant
portfolio-assistant prepare-model --out public/assistant/model
portfolio-assistant compile knowledge-base.json --semantic public/assistant/model --out public/assistant
```
The exit code is 0 on success, 1 for an invalid knowledge base or a file problem, and 2 for incorrect usage. `compile` writes nothing if the source is invalid. A JSON syntax error may show a few characters around the mistake.

`compile` writes two files:

- `knowledge.json`: the normalized knowledge base, with entries sorted by ID.
- `manifest.json`: the manifest and schema versions, the entry count, and the size and SHA-256 hash of each file. `contentHash` is the hash of `knowledge.json`.

The same content always produces identical files, whatever the order of entries or fields in the source. Any change to the content changes `contentHash`.

With `--semantic`, `compile` also writes vectors for semantic search, using the model files from `prepare-model`. See [Semantic search](semantic-search.md#build-pipeline).

### Trying the commands on the sample
From a clone of this repository, after `npm ci`:

```sh
npm run build:lib
node dist/build/cli.js validate examples/demo/knowledge-base.json
node dist/build/cli.js compile examples/demo/knowledge-base.json --out compiled
```

### Adding derived files
`compileKnowledgeBase(data, generators)` from `@alecbytes/portfolio-assistant/build` accepts artifact generators. Each receives the normalized knowledge base and its `contentHash`, and returns files and metadata that are recorded under `artifacts` in the manifest. `semanticArtifact(modelDir)` is the generator for semantic vectors.

## Content workflow
1. Edit approved JSON or deterministically derive records from current public structured content.
2. Validate and review entries, source links and question variants.
3. Compile whenever the content changes, with `--semantic` if the site uses semantic search.
4. Deploy matching versioned data and assets together; test typical and unsupported questions.

No runtime fetching of live résumés, scraping, private records or PDF parsing. Anyone can read delivered data and vectors. See [privacy](privacy-security.md).
