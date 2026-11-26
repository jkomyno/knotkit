import { readUint32ViewOrCopy } from 'knotkit/wire'
import * as z from 'zod/mini'
import { ScalarSketchParseError } from '../../errors'
import type { ScalarKind } from '../../internal/compatibility'
import { buildMinHash } from '../../internal/minhash'
import { bindScalarHash } from '../../internal/hash'
import { MINHASH_MAX_SIGNATURE_SIZE, MINHASH_MIN_SIGNATURE_SIZE } from '../../internal/validation'
import type { ScalarSketch } from '../../scalar-sketch'
import type { MinHashJson } from '../json'
import type { EnvelopeProvenance } from '../provenance'
import { parseAs, parseRecord, parseUint32, parseUint32Array } from '../schemas'
import {
  MAX_UINT32,
  assertStateLength,
  checkedProductStateByteLength,
  copyNumbers,
  isPowerOfTwo,
  writeUint32Values,
} from '../support'
import type { PersistedMinHashState } from '../support'

const MINHASH_WORDS_PER_COORDINATE = 2

export function restoreMinHash(state: PersistedMinHashState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const options = { signatureSize: config.signatureSize, seed: hash.seed }
  const data = { signatureWords: state.signatureWords, observed: state.observed }

  switch (scalarKind) {
    case 'string':
      return buildMinHash((seed) => bindScalarHash('string', seed), options, data)
    case 'bytes':
      return buildMinHash((seed) => bindScalarHash('bytes', seed), options, data)
    case 'uint32':
      return buildMinHash((seed) => bindScalarHash('uint32', seed), options, data)
    case 'uint64':
      return buildMinHash((seed) => bindScalarHash('uint64', seed), options, data)
  }
}

export function writeMinHashBinaryMetadata(view: DataView, offset: number, state: PersistedMinHashState): void {
  view.setUint32(offset, state.identity.config.signatureSize, true)
  view.setUint32(offset + Uint32Array.BYTES_PER_ELEMENT, state.observed ? 1 : 0, true)
}

export function serializeMinHashBinaryState(state: PersistedMinHashState): Uint8Array {
  const bytes = new Uint8Array(state.signatureWords.byteLength)

  writeUint32Values(new DataView(bytes.buffer), 0, state.signatureWords)
  return bytes
}

export function parseMinHashBinaryState(
  state: Uint8Array,
  signatureSize: number,
  observedValue: number,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedMinHashState {
  if (observedValue !== 0 && observedValue !== 1) {
    throw new ScalarSketchParseError('INVALID_STATE', 'MinHash observed metadata must be zero or one')
  }

  const wordCount = requireMinHashWordCount(signatureSize)

  assertStateLength(state, wordCount * Uint32Array.BYTES_PER_ELEMENT)
  const signatureView = readUint32ViewOrCopy(state, 0, wordCount)
  const observed = observedValue === 1

  validateMinHashState(signatureView, observed)
  return persistedMinHashState(scalarKind, provenance, signatureSize, signatureView.slice(), observed)
}

export function serializeMinHashJsonState(captured: PersistedMinHashState): Pick<MinHashJson, 'config' | 'state'> {
  return {
    config: { signatureSize: captured.identity.config.signatureSize },
    state: { observed: captured.observed, signatureWords: copyNumbers(captured.signatureWords) },
  }
}

function jsonSchemasOf() {
  return {
    config: z.strictObject({ signatureSize: z.unknown() }),
    state: z.strictObject({ observed: z.unknown(), signatureWords: z.unknown() }),
    observed: z.boolean(),
  }
}

let jsonSchemas: ReturnType<typeof jsonSchemasOf> | undefined

export function parseMinHashJsonState(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedMinHashState {
  const schemas = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(schemas.config, configValue, 'MinHash config')
  const state = parseRecord(schemas.state, stateValue, 'MinHash state')
  const signatureSize = parseUint32(config.signatureSize, 'MinHash signatureSize')
  const wordCount = requireMinHashWordCount(signatureSize)
  const observed = parseAs(schemas.observed, state.observed, 'INVALID_STATE', 'MinHash observed')
  const signatureWords = parseUint32Array(state.signatureWords, wordCount, 'MinHash signatureWords')

  validateMinHashState(signatureWords, observed)
  return persistedMinHashState(scalarKind, provenance, signatureSize, signatureWords, observed)
}

function persistedMinHashState(
  scalarKind: ScalarKind,
  { hashIdentity, seedSchedule }: EnvelopeProvenance,
  signatureSize: number,
  signatureWords: Uint32Array,
  observed: boolean,
): PersistedMinHashState {
  return {
    kind: 'minhash',
    identity: {
      kind: 'minhash',
      scalarKind,
      hash: hashIdentity,
      seedSchedule,
      config: { signatureSize },
    },
    signatureWords,
    observed,
  }
}

/** Validate a persisted signature size and derive the word count its state must carry. */
function requireMinHashWordCount(signatureSize: number): number {
  if (
    signatureSize < MINHASH_MIN_SIGNATURE_SIZE ||
    signatureSize > MINHASH_MAX_SIGNATURE_SIZE ||
    !isPowerOfTwo(signatureSize)
  ) {
    throw new ScalarSketchParseError('INVALID_STATE', 'MinHash signatureSize is invalid')
  }

  checkedProductStateByteLength(
    signatureSize,
    MINHASH_WORDS_PER_COORDINATE,
    Uint32Array.BYTES_PER_ELEMENT,
    'MinHash state',
  )
  return signatureSize * MINHASH_WORDS_PER_COORDINATE
}

/** An unobserved signature is the canonical all-maximum word array. */
function validateMinHashState(signatureWords: Uint32Array, observed: boolean): void {
  if (observed) {
    return
  }

  for (let index = 0; index < signatureWords.length; index += 1) {
    if (signatureWords[index] !== MAX_UINT32) {
      throw new ScalarSketchParseError(
        'INVALID_STATE',
        'Unobserved MinHash state must use the canonical all-max signature',
      )
    }
  }
}
