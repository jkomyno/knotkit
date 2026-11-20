import * as z from 'zod/mini'
import { ScalarSketchParseError } from '../errors'
import type { SeedScheduleIdentity } from '../internal/compatibility'
import type { ScalarSketch } from '../scalar-sketch'
import { SCALAR_SKETCH_WIRE_VERSION } from '../version'
import { validateCountMinDimensions, validateCountMinState } from './families/count-min-sketch'
import { validateHyperLogLogDimensions, validateHyperLogLogState } from './families/hyperloglog'
import { validateMinHashDimensions, validateMinHashState } from './families/minhash'
import { validateBloomDimensions, validateBloomState } from './families/split-block-bloom-filter'
import { requireEnvelopeProvenance } from './provenance'
import type { EnvelopeProvenance } from './provenance'
import {
  parseAs,
  parseCanonicalUint64,
  parseRecord,
  parseScalarKind,
  parseSketchKind,
  parseUint32,
  parseUint32Array,
  parseUint8Array,
} from './schemas'
import {
  CURRENT_PRODUCER_VERSION,
  assertFamilySchedule,
  canonicalHashRecord,
  canonicalScheduleRecord,
  captureScalarSketchState,
  makeIdentity,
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

function jsonSchemasOf() {
  return {
    envelope: z.strictObject({
      wireVersion: z.unknown(),
      producerVersion: z.unknown(),
      kind: z.unknown(),
      scalarKind: z.unknown(),
      hash: z.unknown(),
      seedSchedule: z.unknown(),
      config: z.unknown(),
      state: z.unknown(),
    }),
    hash: z.strictObject({ kind: z.unknown(), version: z.unknown(), seed: z.unknown() }),
    seedSchedule: z.strictObject({ kind: z.unknown(), version: z.unknown() }),
    bloomConfig: z.strictObject({ blockCount: z.unknown() }),
    bloomState: z.strictObject({ updateCount: z.unknown(), words: z.unknown() }),
    hyperLogLogConfig: z.strictObject({ precision: z.unknown(), indexBits: z.unknown(), rankBits: z.unknown() }),
    hyperLogLogBitAllocation: z.object({ indexBits: z.literal('high'), rankBits: z.literal('remaining') }),
    hyperLogLogState: z.strictObject({ registers: z.unknown() }),
    countMinConfig: z.strictObject({ width: z.unknown(), depth: z.unknown(), counterBits: z.unknown() }),
    countMinState: z.strictObject({ totalWeight: z.unknown(), counters: z.unknown() }),
    minHashConfig: z.strictObject({ signatureSize: z.unknown() }),
    minHashState: z.strictObject({ observed: z.unknown(), signatureWords: z.unknown() }),
    boolean: z.boolean(),
  }
}

let jsonSchemas: ReturnType<typeof jsonSchemasOf> | undefined

/**
 * Deserialize exact state from an untrusted logical JSON value.
 * Records must have exactly the documented keys as own data properties. State
 * arrays must use `Array.prototype`, have the exact expected length, and
 * contain own, enumerable numeric data elements at every index without holes,
 * enumerable extras, or symbol properties. Non-enumerable string metadata on
 * an array is ignored because it cannot affect logical restoration. Accessors
 * at logical fields or array indices are rejected through descriptors without
 * invocation.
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
  const json = (jsonSchemas ??= jsonSchemasOf())
  const envelope = parseRecord(json.envelope, value, 'Scalar-sketch JSON envelope')
  const kind = parseSketchKind(envelope.kind)
  const scalarKind = parseScalarKind(envelope.scalarKind)
  const hash = parseRecord(json.hash, envelope.hash, 'Scalar-sketch hash identity')
  const schedule = parseRecord(json.seedSchedule, envelope.seedSchedule, 'Scalar-sketch seed schedule')
  const provenance = requireEnvelopeProvenance({
    wireVersion: envelope.wireVersion,
    producerVersion: envelope.producerVersion,
    hashIdentity: hash,
    seedSchedule: schedule,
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
  const json = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(json.bloomConfig, configValue, 'Bloom config')
  const state = parseRecord(json.bloomState, stateValue, 'Bloom state')
  const { blockCount, wordCount } = validateBloomDimensions(parseUint32(config.blockCount, 'Bloom blockCount'))
  const updateCount = parseCanonicalUint64(state.updateCount, 'Bloom updateCount')
  const words = parseUint32Array(state.words, wordCount, 'Bloom words')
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
  const json = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(json.hyperLogLogConfig, configValue, 'HyperLogLog config')
  const state = parseRecord(json.hyperLogLogState, stateValue, 'HyperLogLog state')
  const { precision, registerCount } = validateHyperLogLogDimensions(
    parseUint32(config.precision, 'HyperLogLog precision'),
  )
  parseAs(json.hyperLogLogBitAllocation, config, 'INVALID_STATE', 'HyperLogLog bit allocation')
  const registers = parseUint8Array(state.registers, registerCount, 'HyperLogLog registers')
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
  const json = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(json.countMinConfig, configValue, 'Count-Min config')
  const state = parseRecord(json.countMinState, stateValue, 'Count-Min state')
  const { width, depth, counterCount } = validateCountMinDimensions(
    parseUint32(config.width, 'Count-Min width'),
    parseUint32(config.depth, 'Count-Min depth'),
    parseUint32(config.counterBits, 'Count-Min counterBits'),
  )
  const totalWeight = parseUint32(state.totalWeight, 'Count-Min totalWeight')
  const counters = parseUint32Array(state.counters, counterCount, 'Count-Min counters')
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
  const json = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(json.minHashConfig, configValue, 'MinHash config')
  const state = parseRecord(json.minHashState, stateValue, 'MinHash state')
  const { signatureSize, wordCount } = validateMinHashDimensions(
    parseUint32(config.signatureSize, 'MinHash signatureSize'),
  )
  const observed = parseAs(json.boolean, state.observed, 'INVALID_STATE', 'MinHash observed')
  const signatureWords = parseUint32Array(state.signatureWords, wordCount, 'MinHash signatureWords')
  validateMinHashState(signatureWords, observed)

  return restoreScalarSketchState({
    kind: 'minhash',
    identity: makeIdentity('minhash', scalarKind, provenance.hashIdentity, provenance.seedSchedule, {
      signatureSize,
    }),
    signatureWords,
    observed,
  })
}
