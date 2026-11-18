import { requireEnvelopeProvenance } from '../internal/compatibility'
import type { EnvelopeProvenance, SeedScheduleIdentity } from '../internal/compatibility'
import { SCALAR_SKETCH_WIRE_VERSION } from '../version'
import { ScalarSketchParseError } from '../errors'
import { validateCountMinDimensions, validateCountMinState } from './families/count-min-sketch'
import { validateHyperLogLogDimensions, validateHyperLogLogState } from './families/hyperloglog'
import { validateMinHashDimensions, validateMinHashState } from './families/minhash'
import { validateBloomDimensions, validateBloomState } from './families/split-block-bloom-filter'
import type { ScalarSketch } from './support'
import {
  CURRENT_PRODUCER_VERSION,
  MAX_UINT32,
  assertFamilySchedule,
  canonicalHashRecord,
  canonicalScheduleRecord,
  captureScalarSketchState,
  makeIdentity,
  requireCanonicalUint64,
  requirePlainRecord,
  requireScalarKind,
  requireSketchKind,
  requireUint32Array,
  requireUint8Array,
  requireUnsignedInteger,
  restoreScalarSketchState,
} from './support'

export interface ScalarSketchJsonHashIdentity {
  readonly kind: 'xxh64'
  readonly version: '0.1.0'
  readonly seed: string
}

interface ScalarSketchJsonBase {
  readonly wireVersion: typeof SCALAR_SKETCH_WIRE_VERSION
  readonly producerVersion: string
  readonly scalarKind: 'string' | 'bytes' | 'uint32' | 'uint64'
  readonly hash: ScalarSketchJsonHashIdentity
  readonly seedSchedule: SeedScheduleIdentity
}

export interface SplitBlockBloomJson extends ScalarSketchJsonBase {
  readonly kind: 'split-block-bloom-filter'
  readonly config: { readonly blockCount: number }
  readonly state: { readonly updateCount: string; readonly words: readonly number[] }
}

export interface HyperLogLogJson extends ScalarSketchJsonBase {
  readonly kind: 'hyperloglog'
  readonly config: { readonly precision: number; readonly indexBits: 'high'; readonly rankBits: 'remaining' }
  readonly state: { readonly registers: readonly number[] }
}

export interface CountMinJson extends ScalarSketchJsonBase {
  readonly kind: 'count-min-sketch'
  readonly config: { readonly width: number; readonly depth: number; readonly counterBits: 32 }
  readonly state: { readonly totalWeight: number; readonly counters: readonly number[] }
}

export interface MinHashJson extends ScalarSketchJsonBase {
  readonly kind: 'minhash'
  readonly config: { readonly signatureSize: number }
  readonly state: { readonly observed: boolean; readonly signatureWords: readonly number[] }
}

/** The stable, inspectable logical JSON form. It is a parsed value, not JSON text. */
export type ScalarSketchJson = SplitBlockBloomJson | HyperLogLogJson | CountMinJson | MinHashJson

/**
 * Serialize exact scalar-sketch state into the stable logical JSON shape.
 * Object keys are inserted in the documented canonical order, while unsigned
 * 64-bit values use canonical decimal strings.
 *
 * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE` or
 * `WRONG_FAMILY` when the value was not produced by this package.
 */
export function serializeScalarSketchJson(sketch: ScalarSketch): ScalarSketchJson {
  const captured = captureScalarSketchState(sketch)
  const hash = canonicalHashRecord(captured.identity.hash)
  const seedSchedule = canonicalScheduleRecord(captured.identity.seedSchedule)

  switch (captured.kind) {
    case 'split-block-bloom-filter':
      return {
        wireVersion: SCALAR_SKETCH_WIRE_VERSION,
        producerVersion: CURRENT_PRODUCER_VERSION,
        kind: captured.kind,
        scalarKind: captured.identity.scalarKind,
        hash,
        seedSchedule,
        config: { blockCount: captured.identity.config.blockCount },
        state: { updateCount: captured.updateCount.toString(), words: copyNumbers(captured.words) },
      }
    case 'hyperloglog':
      return {
        wireVersion: SCALAR_SKETCH_WIRE_VERSION,
        producerVersion: CURRENT_PRODUCER_VERSION,
        kind: captured.kind,
        scalarKind: captured.identity.scalarKind,
        hash,
        seedSchedule,
        config: {
          precision: captured.identity.config.precision,
          indexBits: captured.identity.config.indexBits,
          rankBits: captured.identity.config.rankBits,
        },
        state: { registers: copyNumbers(captured.registers) },
      }
    case 'count-min-sketch':
      return {
        wireVersion: SCALAR_SKETCH_WIRE_VERSION,
        producerVersion: CURRENT_PRODUCER_VERSION,
        kind: captured.kind,
        scalarKind: captured.identity.scalarKind,
        hash,
        seedSchedule,
        config: {
          width: captured.identity.config.width,
          depth: captured.identity.config.depth,
          counterBits: captured.identity.config.counterBits,
        },
        state: { totalWeight: captured.totalWeight, counters: copyNumbers(captured.counters) },
      }
    case 'minhash':
      return {
        wireVersion: SCALAR_SKETCH_WIRE_VERSION,
        producerVersion: CURRENT_PRODUCER_VERSION,
        kind: captured.kind,
        scalarKind: captured.identity.scalarKind,
        hash,
        seedSchedule,
        config: { signatureSize: captured.identity.config.signatureSize },
        state: { observed: captured.observed, signatureWords: copyNumbers(captured.signatureWords) },
      }
  }
}

function copyNumbers(source: Uint8Array | Uint32Array): number[] {
  // oxlint-disable-next-line unicorn/no-new-array
  const values = new Array<number>(source.length)
  for (let index = 0; index < source.length; index += 1) {
    values[index] = source[index]
  }
  return values
}

/**
 * Deserialize exact state from an untrusted logical JSON value.
 * Records must have exact own-data keys. State arrays must use
 * `Array.prototype`, have the exact expected length, and contain own,
 * enumerable numeric data elements at every index without holes, enumerable
 * extras, or symbol properties. Non-enumerable string metadata on an array is
 * ignored because it cannot affect logical restoration. Accessors at logical
 * fields or array indices are rejected through descriptors without invocation.
 *
 * @throws {ScalarSketchParseError} For malformed envelopes, unsupported
 * scalar-sketch versions, unknown discriminants, or invalid family state.
 * @throws {HashParseError} From `@knotkit/hash` for invalid hash identities.
 */
export function deserializeScalarSketchJson(value: unknown): ScalarSketch {
  if (value instanceof Uint8Array) {
    throw new ScalarSketchParseError(
      'WRONG_FORMAT',
      'deserializeScalarSketchJson accepts JSON projections; use deserializeScalarSketch for binary artifacts',
    )
  }
  const envelope = requirePlainRecord(
    value,
    ['wireVersion', 'producerVersion', 'kind', 'scalarKind', 'hash', 'seedSchedule', 'config', 'state'],
    'Scalar-sketch JSON envelope',
  )
  const kind = requireSketchKind(envelope.kind)
  const scalarKind = requireScalarKind(envelope.scalarKind)
  const hash = requirePlainRecord(envelope.hash, ['kind', 'version', 'seed'], 'Scalar-sketch hash identity')
  const schedule = requirePlainRecord(envelope.seedSchedule, ['kind', 'version'], 'Scalar-sketch seed schedule')
  const provenance = requireEnvelopeProvenance({
    wireVersion: envelope.wireVersion,
    producerVersion: envelope.producerVersion,
    hashIdentity: { kind: hash.kind, version: hash.version, seed: hash.seed },
    seedSchedule: { kind: schedule.kind, version: schedule.version },
  })
  assertFamilySchedule(kind, provenance.seedSchedule)

  switch (kind) {
    case 'split-block-bloom-filter':
      return restoreBloom(envelope.config, envelope.state, scalarKind, provenance)
    case 'hyperloglog':
      return restoreHyperLogLog(envelope.config, envelope.state, scalarKind, provenance)
    case 'count-min-sketch':
      return restoreCountMin(envelope.config, envelope.state, scalarKind, provenance)
    case 'minhash':
      return restoreMinHash(envelope.config, envelope.state, scalarKind, provenance)
  }
}

function restoreBloom(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarSketch['scalarKind'],
  provenance: EnvelopeProvenance,
): ScalarSketch {
  const config = requirePlainRecord(configValue, ['blockCount'], 'Bloom config')
  const state = requirePlainRecord(stateValue, ['updateCount', 'words'], 'Bloom state')
  const { blockCount, wordCount } = validateBloomDimensions(config.blockCount)
  const updateCount = requireCanonicalUint64(state.updateCount, 'Bloom updateCount')
  const words = requireUint32Array(state.words, wordCount, 'Bloom words')
  validateBloomState(words, updateCount)

  return restoreScalarSketchState({
    kind: 'split-block-bloom-filter',
    identity: makeIdentity('split-block-bloom-filter', scalarKind, provenance.hashIdentity, provenance.seedSchedule, {
      blockCount,
    }),
    words,
    updateCount,
  })
}

function restoreHyperLogLog(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarSketch['scalarKind'],
  provenance: EnvelopeProvenance,
): ScalarSketch {
  const config = requirePlainRecord(configValue, ['precision', 'indexBits', 'rankBits'], 'HyperLogLog config')
  const state = requirePlainRecord(stateValue, ['registers'], 'HyperLogLog state')
  const { precision, registerCount } = validateHyperLogLogDimensions(config.precision)
  if (config.indexBits !== 'high' || config.rankBits !== 'remaining') {
    throwInvalidState('HyperLogLog bit allocation is invalid')
  }
  const registers = requireUint8Array(state.registers, registerCount, 'HyperLogLog registers')
  validateHyperLogLogState(registers, precision)

  return restoreScalarSketchState({
    kind: 'hyperloglog',
    identity: makeIdentity('hyperloglog', scalarKind, provenance.hashIdentity, provenance.seedSchedule, {
      precision,
      indexBits: 'high',
      rankBits: 'remaining',
    }),
    registers,
  })
}

function restoreCountMin(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarSketch['scalarKind'],
  provenance: EnvelopeProvenance,
): ScalarSketch {
  const config = requirePlainRecord(configValue, ['width', 'depth', 'counterBits'], 'Count-Min config')
  const state = requirePlainRecord(stateValue, ['totalWeight', 'counters'], 'Count-Min state')
  const { width, depth, counterCount } = validateCountMinDimensions(config.width, config.depth, config.counterBits)
  const totalWeight = requireUnsignedInteger(state.totalWeight, MAX_UINT32, 'Count-Min totalWeight')
  const counters = requireUint32Array(state.counters, counterCount, 'Count-Min counters')
  validateCountMinState(counters, width, depth, totalWeight)

  return restoreScalarSketchState({
    kind: 'count-min-sketch',
    identity: makeIdentity('count-min-sketch', scalarKind, provenance.hashIdentity, provenance.seedSchedule, {
      width,
      depth,
      counterBits: 32,
    }),
    counters,
    totalWeight,
  })
}

function restoreMinHash(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarSketch['scalarKind'],
  provenance: EnvelopeProvenance,
): ScalarSketch {
  const config = requirePlainRecord(configValue, ['signatureSize'], 'MinHash config')
  const state = requirePlainRecord(stateValue, ['observed', 'signatureWords'], 'MinHash state')
  const { signatureSize, wordCount } = validateMinHashDimensions(config.signatureSize)
  if (typeof state.observed !== 'boolean') {
    throwInvalidState('MinHash observed must be a boolean')
  }
  const signatureWords = requireUint32Array(state.signatureWords, wordCount, 'MinHash signatureWords')
  validateMinHashState(signatureWords, state.observed)

  return restoreScalarSketchState({
    kind: 'minhash',
    identity: makeIdentity('minhash', scalarKind, provenance.hashIdentity, provenance.seedSchedule, {
      signatureSize,
    }),
    signatureWords,
    observed: state.observed,
  })
}

function throwInvalidState(message: string): never {
  throw new ScalarSketchParseError('INVALID_STATE', message)
}
