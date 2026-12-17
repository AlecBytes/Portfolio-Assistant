import { describe, expect, test } from 'vitest';
import { SEMANTIC_MODEL } from '../../src/semantic/model.js';
import {
  decodeVectors,
  encodeVectors,
  rankEntries,
  VectorIndexError,
  type VectorIndex,
} from '../../src/semantic/vectors.js';

const { dimensions } = SEMANTIC_MODEL;

/** A unit vector pointing mostly along one axis. */
function unit(axis: number, tilt = 0): Float32Array {
  const vector = new Float32Array(dimensions);
  vector[axis] = Math.cos(tilt);
  vector[axis + 1] = Math.sin(tilt);
  return vector;
}

function bufferOf(vectors: Float32Array[]): ArrayBuffer {
  return encodeVectors(vectors).slice().buffer;
}

const index: VectorIndex = { format: 1, dimensions, entryIds: ['a', 'b'], rows: [0, 0, 1] };
const vectors = [unit(0), unit(10), unit(20)];

describe('stored vectors', () => {
  test('decode to what was encoded', () => {
    const decoded = decodeVectors(index, bufferOf(vectors));
    expect(decoded).toEqual(Float32Array.from(vectors.flatMap((vector) => [...vector])));
  });

  test.each([
    ['another format', { ...index, format: 2 }],
    ['other dimensions', { ...index, dimensions: 768 }],
    ['a missing entry', { ...index, rows: [0, 0, 2] }],
    ['a fractional row', { ...index, rows: [0, 0, 0.5] }],
    ['duplicate entry IDs', { ...index, entryIds: ['a', 'a'] }],
    ['an extra row', { ...index, rows: [0, 0, 1, 1] }],
    ['not an index', null],
  ])('are rejected with %s', (_, changed) => {
    expect(() => decodeVectors(changed, bufferOf(vectors))).toThrow(VectorIndexError);
  });

  test('are rejected when not normalized', () => {
    const scaled = vectors.map((vector) => vector.map((value) => value * 2));
    expect(() => decodeVectors(index, bufferOf(scaled))).toThrow('normalized');
  });
});

describe('ranking', () => {
  const stored = decodeVectors(index, bufferOf(vectors));

  test('scores each entry by its closest vector', () => {
    expect(rankEntries(index, stored, unit(10, 0.1), 10)).toEqual([
      { entryId: 'a', score: Math.round(Math.cos(0.1) * 1e6) / 1e6 },
      { entryId: 'b', score: 0 },
    ]);
  });

  test('orders equal scores by entry ID and respects the limit', () => {
    const twins = { ...index, entryIds: ['b', 'a'], rows: [0, 1, 1] };
    const twinVectors = decodeVectors(twins, bufferOf([unit(0), unit(0), unit(20)]));
    expect(rankEntries(twins, twinVectors, unit(0), 10).map(({ entryId }) => entryId)).toEqual([
      'a',
      'b',
    ]);
    expect(rankEntries(twins, twinVectors, unit(0), 1)).toHaveLength(1);
  });
});
