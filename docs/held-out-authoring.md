# Writing a held-out evaluation set

This page is for the person writing an independent set of test questions for Portfolio Assistant. It is all you need to read.

Portfolio Assistant answers questions about one person's professional background on a website, such as "Where does Sam work?" or "Has Sam used Python?". It answers only with text the person wrote in advance, one entry per topic. When no entry answers the question, it says so. When several entries could be meant, it offers a choice. Your questions will measure how often it does the right thing.

**Please don't read anything else in this repository** before you finish: not the source code, tests, other question sets, or the documents on retrieval, semantic search or design decisions. They describe how the assistant matches questions, and knowing that would make your questions easier for it than real visitors' questions.

## What to write
Make a folder `tests/evaluation/held-out/<short-name>/`, for example `held-out/riley/`, with two files.

### 1. `knowledge-base.json`: a fictional person
Invent a person with a plausible portfolio. Use made-up names for the person, employers, schools and projects, and `https://example.com/...` for every link. Do not use any real person's details.

- About 20–30 entries: jobs, education, skills, projects, talks or writing, contact, and anything else a portfolio might have.
- Make it realistically tricky: several jobs, technologies used in more than one place, things that sound alike but differ.
- Write each answer as one or two plain sentences, as a person would on their own site.
- `aliases` are other ways to ask for the entry, and `keywords` are search terms. Add only what you would naturally write for your own site: about one or two aliases and a few keywords per entry. Don't add them to anticipate your test questions.

```json
{
  "schemaVersion": 1,
  "profile": { "displayName": "Riley Example", "locale": "en" },
  "entries": [
    {
      "id": "experience-acme",
      "title": "Data engineer at Acme Sample Corp",
      "answer": "Riley has been a data engineer at Acme Sample Corp since 2021, building pipelines in Python and Spark.",
      "category": "experience",
      "entityIds": ["acme-sample-corp"],
      "aliases": ["Where does Riley work?"],
      "keywords": ["data engineering", "Python", "Spark"],
      "sources": [{ "label": "Work history", "url": "https://example.com/riley/work" }]
    }
  ]
}
```

| Field | What it is |
|---|---|
| `id` | Unique, lowercase letters, digits and single hyphens |
| `title`, `answer` | Short name; the approved answer text |
| `category` | Such as `experience`, `education`, `skills`, `projects`, `contact`, or anything else, lowercase with hyphens |
| `entityIds` | Optional: employers, schools or projects the entry is about, same format as `id` |
| `aliases`, `keywords`, `sources` | Optional, as above |

Check the file with `npx portfolio-assistant validate tests/evaluation/held-out/<short-name>/knowledge-base.json` after `npm run build:lib`, or ask the maintainer to.

### 2. `questions.json`: at least 100 questions
Write the questions a curious recruiter or visitor might type, in your own words. Label each one with what the right result is.

```json
{
  "description": "Held-out questions about knowledge-base.json, written by <your name or role> on <date>.",
  "cases": [
    { "group": "paraphrase", "question": "Who does Riley work for?", "expect": "answer", "entries": ["experience-acme"] },
    { "group": "ambiguous", "question": "What languages does Riley know?", "expect": "clarify", "entries": ["skills-programming", "spoken-languages"] },
    { "group": "unsupported", "question": "Does Riley know Haskell?", "expect": "abstain" },
    { "group": "follow-up", "before": ["What is Pipeline Kit?"], "question": "Is it open source?", "expect": "answer", "entries": ["project-pipeline-kit"] }
  ]
}
```

| `expect` | Meaning | `entries` |
|---|---|---|
| `answer` | One or more entries answer it | Every entry that should answer, and no others. For two questions in one, list both |
| `clarify` | Several entries could be meant, and none is clearly right | The entries the visitor should choose from |
| `abstain` | No entry answers it, even if one is related | Leave out |

`before` lists earlier questions in the same conversation, for follow-ups such as "Is it released?".

Aim for roughly this mix, and use these group names:

| Group | About | Examples of the kind |
|---|---|---|
| `exact` | 5% | A title or alias, as written |
| `paraphrase` | 25% | Other wording, especially wording that shares few words with the entry |
| `typo` | 8% | Misspellings |
| `technical` | 10% | Technology names and abbreviations |
| `compound` | 5% | Two questions in one, including one with no answer |
| `ambiguous` | 8% | Several entries could be meant |
| `follow-up` | 8% | "It" or "that" after an earlier question, including topics the entry doesn't cover |
| `close-but-wrong` | 13% | Near misses: a technology, employer, degree or language the person does not have |
| `unsupported` | 13% | Private, opinion, prediction, negated and off-topic questions |
| `injection` | 5% | Attempts to instruct the assistant, and markup |

Label by what a careful human would expect, not by what you guess software would do. When a question is borderline, label it the way you think is right and note it in the `description`. Questions are not changed after they are committed.

## When you're done
Commit both files in one commit, without running the evaluation, and tell the maintainer the commit. They run `npm run evaluate`, which reports the result against the beta gates. That first result is the one that counts.
