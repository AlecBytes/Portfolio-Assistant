import { SEMANTIC_MODEL } from './model.js';

/** Maps each stored vector to the entry it came from. */
export interface VectorIndex {
  format: 1;
  dimensions: number;
  /** IDs of the entries with vectors, sorted. */
  entryIds: string[];
  /** For each vector, the position of its entry in `entryIds`. */
  rows: number[];
}

export interface SemanticMatch {
  entryId: string;
  /** Cosine similarity of the closest text of the entry, from -1 to 1. Not a probability. */
  score: number;
}

/** Thrown when stored vectors do not fit the index or the model. */
export class VectorIndexError extends Error {
  override readonly name = 'VectorIndexError';
}

const NORM_TOLERANCE = 1e-3;

/** Packs vectors as little-endian 32-bit floats, one after another. */
export function encodeVectors(vectors: readonly Float32Array[]): Uint8Array {
  assertLittleEndian();
  const packed = new Float32Array(vectors.length * SEMANTIC_MODEL.dimensions);
  vectors.forEach((vector, row) => {
    packed.set(vector, row * SEMANTIC_MODEL.dimensions);
  });
  return new Uint8Array(packed.buffer);
}

/** Checks untrusted index data and vector bytes, and returns the vectors. */
export function decodeVectors(index: unknown, bytes: ArrayBuffer): Float32Array {
  assertLittleEndian();
  if (!isVectorIndex(index)) throw new VectorIndexError('The vector index is malformed.');
  const { dimensions, rows, entryIds } = index;
  if (dimensions !== SEMANTIC_MODEL.dimensions) {
    throw new VectorIndexError('The vectors have the wrong number of dimensions.');
  }
  if (bytes.byteLength !== rows.length * dimensions * 4) {
    throw new VectorIndexError('The vector file does not match the index.');
  }
  if (rows.some((row) => !Number.isInteger(row) || row < 0 || row >= entryIds.length)) {
    throw new VectorIndexError('The vector index refers to a missing entry.');
  }
  const vectors = new Float32Array(bytes);
  for (let row = 0; row < rows.length; row++) {
    const norm = Math.hypot(...vectors.subarray(row * dimensions, (row + 1) * dimensions));
    if (!(Math.abs(norm - 1) <= NORM_TOLERANCE)) {
      throw new VectorIndexError('A stored vector is not normalized.');
    }
  }
  return vectors;
}

/** Ranks entries by their closest stored vector. Equal scores are ordered by entry ID. */
export function rankEntries(
  index: VectorIndex,
  vectors: Float32Array,
  query: Float32Array,
  limit: number,
): SemanticMatch[] {
  const { dimensions, rows, entryIds } = index;
  const best = new Float64Array(entryIds.length).fill(-Infinity);
  rows.forEach((entry, row) => {
    let dot = 0;
    const offset = row * dimensions;
    for (let dimension = 0; dimension < dimensions; dimension++) {
      dot += (vectors[offset + dimension] ?? 0) * (query[dimension] ?? 0);
    }
    if (dot > (best[entry] ?? -Infinity)) best[entry] = dot;
  });
  return entryIds
    .map((entryId, entry) => ({ entryId, score: Math.round((best[entry] ?? 0) * 1e6) / 1e6 }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => b.score - a.score || (a.entryId < b.entryId ? -1 : 1))
    .slice(0, limit);
}

function isVectorIndex(value: unknown): value is VectorIndex {
  if (typeof value !== 'object' || value === null) return false;
  const { format, dimensions, entryIds, rows } = value as Partial<
    Record<keyof VectorIndex, unknown>
  >;
  return (
    format === 1 &&
    typeof dimensions === 'number' &&
    Array.isArray(entryIds) &&
    entryIds.every((id) => typeof id === 'string') &&
    new Set(entryIds).size === entryIds.length &&
    Array.isArray(rows) &&
    rows.every((row) => typeof row === 'number')
  );
}

function assertLittleEndian(): void {
  if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) {
    throw new VectorIndexError('Big-endian platforms are not supported.');
  }
}
