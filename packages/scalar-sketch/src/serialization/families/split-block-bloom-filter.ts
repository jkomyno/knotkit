import { readUint32ViewOrCopy } from 'knotkit/wire'
import * as z from 'zod/mini'
import { ScalarSketchParseError } from '../../errors'
import type { ScalarKind } from '../../internal/compatibility'
import { createSplitBlockBloomFilter } from '../../internal/split-block-bloom-filter'
import { bindScalarHash } from '../../internal/hash'
import type { ScalarSketch } from '../../scalar-sketch'
import type { SplitBlockBloomJson } from '../json'
import type { EnvelopeProvenance } from '../provenance'
import { parseCanonicalUint64, parseRecord, parseUint32, parseUint32Array } from '../schemas'
import {
  assertStateLength,
  checkedProductStateByteLength,
  copyNumbers,
  isPowerOfTwo,
  writeUint32Values,
} from '../support'
import type { PersistedSplitBlockBloomState } from '../support'

const BLOOM_WORDS_PER_BLOCK = 8
const UPDATE_COUNT_BYTES = BigUint64Array.BYTES_PER_ELEMENT

export function restoreBloom(state: PersistedSplitBlockBloomState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const data = { words: state.words, updateAttempts: state.updateCount }
  switch (scalarKind) {
    case 'string':
      return createSplitBlockBloomFilter(bindScalarHash('string', hash.seed), config.blockCount, data)
    case 'bytes':
      return createSplitBlockBloomFilter(bindScalarHash('bytes', hash.seed), config.blockCount, data)
    case 'uint32':
      return createSplitBlockBloomFilter(bindScalarHash('uint32', hash.seed), config.blockCount, data)
    case 'uint64':
      return createSplitBlockBloomFilter(bindScalarHash('uint64', hash.seed), config.blockCount, data)
  }
}

export function writeBloomBinaryMetadata(view: DataView, offset: number, state: PersistedSplitBlockBloomState): void {
  view.setUint32(offset, state.identity.config.blockCount, true)
}

export function serializeBloomBinaryState(state: PersistedSplitBlockBloomState): Uint8Array {
  const bytes = new Uint8Array(UPDATE_COUNT_BYTES + state.words.byteLength)
  const view = new DataView(bytes.buffer)
  view.setBigUint64(0, state.updateCount, true)
  writeUint32Values(view, UPDATE_COUNT_BYTES, state.words)
  return bytes
}

export function parseBloomBinaryState(
  state: Uint8Array,
  blockCount: number,
  reservedMetadata: number,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedSplitBlockBloomState {
  if (reservedMetadata !== 0) {
    throw new ScalarSketchParseError('INVALID_PACKAGE_HEADER', 'Bloom reserved family metadata must be zero')
  }
  const wordCount = requireBloomWordCount(blockCount)
  assertStateLength(state, UPDATE_COUNT_BYTES + wordCount * Uint32Array.BYTES_PER_ELEMENT)
  const view = new DataView(state.buffer, state.byteOffset, state.byteLength)
  const updateCount = view.getBigUint64(0, true)
  const wordsView = readUint32ViewOrCopy(state, UPDATE_COUNT_BYTES, wordCount)
  validateBloomState(wordsView, updateCount)
  return persistedBloomState(scalarKind, provenance, blockCount, wordsView.slice(), updateCount)
}

export function serializeBloomJsonState(
  state: PersistedSplitBlockBloomState,
): Pick<SplitBlockBloomJson, 'config' | 'state'> {
  return {
    config: { blockCount: state.identity.config.blockCount },
    state: { updateCount: state.updateCount.toString(), words: copyNumbers(state.words) },
  }
}

function jsonSchemasOf() {
  return {
    config: z.strictObject({ blockCount: z.unknown() }),
    state: z.strictObject({ updateCount: z.unknown(), words: z.unknown() }),
  }
}

let jsonSchemas: ReturnType<typeof jsonSchemasOf> | undefined

export function parseBloomJsonState(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedSplitBlockBloomState {
  const schemas = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(schemas.config, configValue, 'Bloom config')
  const state = parseRecord(schemas.state, stateValue, 'Bloom state')
  const blockCount = parseUint32(config.blockCount, 'Bloom blockCount')
  const wordCount = requireBloomWordCount(blockCount)
  const updateCount = parseCanonicalUint64(state.updateCount, 'Bloom updateCount')
  const words = parseUint32Array(state.words, wordCount, 'Bloom words')
  validateBloomState(words, updateCount)
  return persistedBloomState(scalarKind, provenance, blockCount, words, updateCount)
}

function persistedBloomState(
  scalarKind: ScalarKind,
  { hashIdentity, seedSchedule }: EnvelopeProvenance,
  blockCount: number,
  words: Uint32Array,
  updateCount: bigint,
): PersistedSplitBlockBloomState {
  return {
    kind: 'split-block-bloom-filter',
    identity: {
      kind: 'split-block-bloom-filter',
      scalarKind,
      hash: hashIdentity,
      seedSchedule,
      config: { blockCount },
    },
    words,
    updateCount,
  }
}

/** Validate a persisted block count and derive the word count its state must carry. */
function requireBloomWordCount(blockCount: number): number {
  if (blockCount < 1 || !isPowerOfTwo(blockCount)) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom blockCount must be a positive power of two')
  }
  checkedProductStateByteLength(blockCount, BLOOM_WORDS_PER_BLOCK, Uint32Array.BYTES_PER_ELEMENT, 'Bloom state')
  return blockCount * BLOOM_WORDS_PER_BLOCK
}

/** An empty word array and a zero update count must appear together. */
function validateBloomState(words: Uint32Array, updateCount: bigint): void {
  let allZero = true
  for (let index = 0; index < words.length; index += 1) {
    if (words[index] !== 0) {
      allZero = false
      break
    }
  }
  if ((updateCount === 0n) !== allZero) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom empty state is not canonical')
  }
}
