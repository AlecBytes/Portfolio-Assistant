import { createHash } from 'node:crypto';
import {
  validateKnowledgeBase,
  type KnowledgeBase,
  type KnowledgeBaseIssue,
} from '../core/index.js';

export const KNOWLEDGE_FILE = 'knowledge.json';
export const MANIFEST_FILE = 'manifest.json';

export interface OutputFile {
  /** Relative path using forward slashes. */
  path: string;
  data: Uint8Array;
}

export interface ManifestFile {
  path: string;
  bytes: number;
  /** Hex-encoded SHA-256 of the file. */
  sha256: string;
}

export interface ManifestArtifact {
  files: ManifestFile[];
  metadata: Record<string, string | number | boolean>;
}

export interface KnowledgeManifest {
  manifestVersion: 1;
  /** Format version of the knowledge base file. */
  schemaVersion: number;
  /** SHA-256 of the knowledge base file. Derived data is valid only for the same hash. */
  contentHash: string;
  entryCount: number;
  knowledge: ManifestFile;
  /** Output of each artifact generator, by generator name. */
  artifacts: Record<string, ManifestArtifact>;
}

/** Produces extra files derived from the knowledge base, such as a vector index. */
export interface ArtifactGenerator {
  /** Key in the manifest, and the folder the files go in. */
  name: string;
  generate: (input: { knowledgeBase: KnowledgeBase; contentHash: string }) => Promise<{
    /** Each path is a file name inside the generator's folder. */
    files: OutputFile[];
    metadata: ManifestArtifact['metadata'];
  }>;
}

export interface CompiledKnowledge {
  manifest: KnowledgeManifest;
  /** Every file to deploy, with the manifest last. */
  files: OutputFile[];
}

export class KnowledgeBaseError extends Error {
  override readonly name = 'KnowledgeBaseError';

  constructor(readonly issues: readonly KnowledgeBaseIssue[]) {
    super(`Invalid knowledge base. Problems found: ${String(issues.length)}`);
  }
}

/**
 * Validates a knowledge base and compiles it into deployable files. Equivalent input always
 * produces identical files: entries are sorted by ID and nothing depends on time or environment.
 *
 * @throws {KnowledgeBaseError} If the input is invalid.
 */
export async function compileKnowledgeBase(
  input: unknown,
  generators: readonly ArtifactGenerator[] = [],
): Promise<CompiledKnowledge> {
  const validation = validateKnowledgeBase(input);
  if (!validation.ok) throw new KnowledgeBaseError(validation.issues);

  const knowledgeBase: KnowledgeBase = {
    ...validation.knowledgeBase,
    entries: [...validation.knowledgeBase.entries].sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
  const knowledgeFile = jsonFile(KNOWLEDGE_FILE, knowledgeBase);
  const knowledge = describeFile(knowledgeFile);
  const contentHash = knowledge.sha256;

  const files = [knowledgeFile];
  const artifacts: KnowledgeManifest['artifacts'] = {};
  for (const generator of generators) {
    const { name } = generator;
    assertSafeName(name);
    if (Object.hasOwn(artifacts, name)) throw new Error(`Duplicate artifact generator: ${name}`);
    const output = await generator.generate({ knowledgeBase, contentHash });
    const artifactFiles = output.files.map(({ path, data }) => {
      assertSafeName(path);
      return { path: `${name}/${path}`, data };
    });
    files.push(...artifactFiles);
    artifacts[name] = { files: artifactFiles.map(describeFile), metadata: output.metadata };
  }

  const manifest: KnowledgeManifest = {
    manifestVersion: 1,
    schemaVersion: knowledgeBase.schemaVersion,
    contentHash,
    entryCount: knowledgeBase.entries.length,
    knowledge,
    artifacts,
  };
  files.push(jsonFile(MANIFEST_FILE, manifest));
  return { manifest, files };
}

function jsonFile(path: string, value: unknown): OutputFile {
  return { path, data: new TextEncoder().encode(`${JSON.stringify(value)}\n`) };
}

function describeFile({ path, data }: OutputFile): ManifestFile {
  return { path, bytes: data.byteLength, sha256: createHash('sha256').update(data).digest('hex') };
}

/** Keeps generated files inside the output folder and clear of the compiler's own files. */
function assertSafeName(name: string): void {
  if (!/^[a-z0-9][\w.-]*$/i.test(name) || name === KNOWLEDGE_FILE || name === MANIFEST_FILE) {
    throw new Error(`Invalid artifact name: ${name}`);
  }
}
