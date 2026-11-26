import { readUint32ViewOrCopy } from 'knotkit/wire'
import * as z from 'zod/mini'
import { ScalarSketchParseError } from '../../errors'
import type { CountMinCompatibilityConfig, ScalarKind } from '../../internal/compatibility'
import { buildCountMinSketch } from '../../internal/count-min-sketch'
import { bindScalarHash } from '../../internal/hash'
import { COUNT_MIN_MAX_DEPTH } from '../../internal/validation'
import type { ScalarSketch } from '../../scalar-sketch'
import type { CountMinJson } from '../json'
import type { EnvelopeProvenance } from '../provenance'
import { parseRecord, parseUint32, parseUint32Array } from '../schemas'
import {
  assertStateLength,
  checkedProductStateByteLength,
  copyNumbers,
  isPowerOfTwo,
  writeUint32Values,
} from '../support'
import type { PersistedCountMinState } from '../support'

const TOTAL_WEIGHT_BYTES = Uint32Array.BYTES_PER_ELEMENT

interface CountMinDimensions {
  readonly width: number
  readonly depth: number
  readonly counterCount: number
}

export function restoreCountMin(state: PersistedCountMinState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const options = { width: config.width, depth: config.depth, seed: hash.seed }
  const data = { counters: state.counters, totalWeight: state.totalWeight }

  switch (scalarKind) {
    case 'string':
      return buildCountMinSketch((seed) => bindScalarHash('string', seed), options, data)
    case 'bytes':
      return buildCountMinSketch((seed) => bindScalarHash('bytes', seed), options, data)
    case 'uint32':
      return buildCountMinSketch((seed) => bindScalarHash('uint32', seed), options, data)
    case 'uint64':
      return buildCountMinSketch((seed) => bindScalarHash('uint64', seed), options, data)
  }
}

export function writeCountMinBinaryMetadata(view: DataView, offset: number, config: CountMinCompatibilityConfig): void {
  view.setUint32(offset, config.width, true)
  view.setUint32(offset + Uint32Array.BYTES_PER_ELEMENT, config.depth | (config.counterBits << 8), true)
}

export function serializeCountMinBinaryState(state: PersistedCountMinState): Uint8Array {
  const bytes = new Uint8Array(TOTAL_WEIGHT_BYTES + state.counters.byteLength)
  const view = new DataView(bytes.buffer)

  view.setUint32(0, state.totalWeight, true)
  writeUint32Values(view, TOTAL_WEIGHT_BYTES, state.counters)
  return bytes
}

export function parseCountMinBinaryState(
  state: Uint8Array,
  width: number,
  packedMetadata: number,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedCountMinState {
  if (packedMetadata >>> 16 !== 0) {
    throw new ScalarSketchParseError('INVALID_PACKAGE_HEADER', 'Count-Min reserved family metadata must be zero')
  }

  const depth = packedMetadata & 0xff
  const counterBits = (packedMetadata >>> 8) & 0xff
  const dimensions = validateCountMinDimensions(width, depth, counterBits)

  assertStateLength(state, TOTAL_WEIGHT_BYTES + dimensions.counterCount * Uint32Array.BYTES_PER_ELEMENT)
  const totalWeight = new DataView(state.buffer, state.byteOffset, state.byteLength).getUint32(0, true)
  const countersView = readUint32ViewOrCopy(state, TOTAL_WEIGHT_BYTES, dimensions.counterCount)

  validateCountMinState(countersView, dimensions.width, dimensions.depth, totalWeight)
  return persistedCountMinState(scalarKind, provenance, dimensions, countersView.slice(), totalWeight)
}

export function serializeCountMinJsonState(captured: PersistedCountMinState): Pick<CountMinJson, 'config' | 'state'> {
  const { width, depth, counterBits } = captured.identity.config

  return {
    config: { width, depth, counterBits },
    state: { totalWeight: captured.totalWeight, counters: copyNumbers(captured.counters) },
  }
}

function jsonSchemasOf() {
  return {
    config: z.strictObject({ width: z.unknown(), depth: z.unknown(), counterBits: z.unknown() }),
    state: z.strictObject({ totalWeight: z.unknown(), counters: z.unknown() }),
  }
}

let jsonSchemas: ReturnType<typeof jsonSchemasOf> | undefined

export function parseCountMinJsonState(
  configValue: unknown,
  stateValue: unknown,
  scalarKind: ScalarKind,
  provenance: EnvelopeProvenance,
): PersistedCountMinState {
  const schemas = (jsonSchemas ??= jsonSchemasOf())
  const config = parseRecord(schemas.config, configValue, 'Count-Min config')
  const state = parseRecord(schemas.state, stateValue, 'Count-Min state')
  const dimensions = validateCountMinDimensions(
    parseUint32(config.width, 'Count-Min width'),
    parseUint32(config.depth, 'Count-Min depth'),
    parseUint32(config.counterBits, 'Count-Min counterBits'),
  )
  const totalWeight = parseUint32(state.totalWeight, 'Count-Min totalWeight')
  const counters = parseUint32Array(state.counters, dimensions.counterCount, 'Count-Min counters')

  validateCountMinState(counters, dimensions.width, dimensions.depth, totalWeight)
  return persistedCountMinState(scalarKind, provenance, dimensions, counters, totalWeight)
}

function persistedCountMinState(
  scalarKind: ScalarKind,
  { hashIdentity, seedSchedule }: EnvelopeProvenance,
  { width, depth }: CountMinDimensions,
  counters: Uint32Array,
  totalWeight: number,
): PersistedCountMinState {
  return {
    kind: 'count-min-sketch',
    identity: {
      kind: 'count-min-sketch',
      scalarKind,
      hash: hashIdentity,
      seedSchedule,
      config: { width, depth, counterBits: 32 },
    },
    counters,
    totalWeight,
  }
}

/** Validate persisted grid dimensions and counter width, and derive the counter count its state must carry. */
function validateCountMinDimensions(width: number, depth: number, counterBits: number): CountMinDimensions {
  if (width < 4 || !isPowerOfTwo(width) || depth < 1 || depth > COUNT_MIN_MAX_DEPTH || counterBits !== 32) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min dimensions or counter width are invalid')
  }

  checkedProductStateByteLength(width, depth, Uint32Array.BYTES_PER_ELEMENT, 'Count-Min state')
  return { width, depth, counterCount: width * depth }
}

/** Every row of counters sums to exactly the total weight, and no prefix of a row exceeds it. */
function validateCountMinState(counters: ArrayLike<number>, width: number, depth: number, totalWeight: number): void {
  for (let row = 0; row < depth; row += 1) {
    let rowSum = 0

    for (let column = 0; column < width; column += 1) {
      rowSum += counters[row * width + column]

      if (rowSum > totalWeight) {
        throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min row sum exceeds totalWeight')
      }
    }

    if (rowSum !== totalWeight) {
      throw new ScalarSketchParseError('INVALID_STATE', 'Every Count-Min row sum must equal totalWeight')
    }
  }
}
