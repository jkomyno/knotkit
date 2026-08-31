import type { AnyHashIdentity } from '@knotkit/hash'
import type { CountMinSketchMetadata, CountMinSketchOptions } from '../count-min-sketch'
import { ScalarSketchInvalidInputError } from '../errors'
import { assertSketchesCompatible, SPLITMIX64_SEED_SCHEDULE } from './compatibility'
import type { ScalarKind, SketchCompatibilityIdentity } from './compatibility'
import type { BoundBytesHash, BoundStringHash, BoundUint32Hash, BoundUint64Hash } from './hash'
import { attachInternalState, readInternalState } from './state'
import {
  COUNT_MIN_MAX_DEPTH,
  DEFAULT_COUNT_MIN_CONFIDENCE,
  DEFAULT_COUNT_MIN_EPSILON,
  DEFAULT_HASH_SEED,
  SCALAR_SKETCH_STATE_CAP_BYTES,
  assertCountMinDepth,
  assertProbability,
  checkedStateByteLength,
} from './validation'

const BYTES_PER_COUNTER = Uint32Array.BYTES_PER_ELEMENT
const UINT32_MAX = 0xffff_ffff
const MIN_REDUCIBLE_WIDTH = 4

/** Family domain used by the v1 SplitMix64 row-seed schedule. */
export const COUNT_MIN_SEED_DOMAIN = 0x434d_5300_0000_0001n

export interface CountMinSketchData {
  readonly counters: Uint32Array
  totalWeight: number
}

export interface ResolvedCountMinSketchOptions {
  readonly width: number
  readonly depth: number
  readonly seed: bigint
}

interface BoundCountMinHash<Value, Kind extends ScalarKind> {
  readonly scalarKind: Kind
  readonly identity: AnyHashIdentity
  readonly hashInto: (input: Value, out: Uint32Array) => void
}

interface InternalCountMinSketch<Value, Kind extends ScalarKind> extends CountMinSketchMetadata {
  readonly scalarKind: Kind
  update: (value: Value, weight?: number) => void
  estimate: (value: Value) => number
  merge: (other: InternalCountMinSketch<Value, Kind>) => void
  reduce: (targetWidth: number, targetDepth: number) => InternalCountMinSketch<Value, Kind>
}

/** Resolve requested error bounds into the effective reducible dimensions. */
export function resolveCountMinSketchOptions(options: CountMinSketchOptions): ResolvedCountMinSketchOptions {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new ScalarSketchInvalidInputError('INVALID_DIMENSION', 'Count-Min options must be an object')
  }

  const requestedEpsilon = assertProbability(options.epsilon ?? DEFAULT_COUNT_MIN_EPSILON, 'epsilon')
  const requestedConfidence = assertProbability(options.confidence ?? DEFAULT_COUNT_MIN_CONFIDENCE, 'confidence')
  let depth = 1
  while (depth < COUNT_MIN_MAX_DEPTH && confidenceForDepth(depth) < requestedConfidence) {
    depth += 1
  }
  if (confidenceForDepth(depth) < requestedConfidence) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_DIMENSION',
      `Count-Min confidence would require more than ${COUNT_MIN_MAX_DEPTH} rows`,
    )
  }
  assertCountMinDepth(depth)

  const requiredWidth = Math.ceil(Math.E / requestedEpsilon)
  const width = 2 ** Math.ceil(Math.log2(requiredWidth))
  const maximumWidth = Math.floor(SCALAR_SKETCH_STATE_CAP_BYTES / (depth * BYTES_PER_COUNTER))
  if (!Number.isSafeInteger(width) || width > maximumWidth) {
    throw new ScalarSketchInvalidInputError(
      'STATE_TOO_LARGE',
      `Count-Min sketch would exceed the ${SCALAR_SKETCH_STATE_CAP_BYTES}-byte scalar-sketch state cap`,
    )
  }
  checkedStateByteLength(width * depth, BYTES_PER_COUNTER, 'Count-Min sketch')

  return { width, depth, seed: options.seed ?? DEFAULT_HASH_SEED }
}

export function createCountMinSketch(
  baseHash: BoundStringHash,
  rowHashes: readonly BoundStringHash[],
  width: number,
  initialData?: CountMinSketchData,
): InternalCountMinSketch<string, 'string'>
export function createCountMinSketch(
  baseHash: BoundBytesHash,
  rowHashes: readonly BoundBytesHash[],
  width: number,
  initialData?: CountMinSketchData,
): InternalCountMinSketch<Uint8Array, 'bytes'>
export function createCountMinSketch(
  baseHash: BoundUint32Hash,
  rowHashes: readonly BoundUint32Hash[],
  width: number,
  initialData?: CountMinSketchData,
): InternalCountMinSketch<number, 'uint32'>
export function createCountMinSketch(
  baseHash: BoundUint64Hash,
  rowHashes: readonly BoundUint64Hash[],
  width: number,
  initialData?: CountMinSketchData,
): InternalCountMinSketch<bigint, 'uint64'>
export function createCountMinSketch<Value, Kind extends ScalarKind>(
  baseHash: BoundCountMinHash<Value, Kind>,
  rowHashes: readonly BoundCountMinHash<Value, Kind>[],
  width: number,
  initialData?: CountMinSketchData,
): InternalCountMinSketch<Value, Kind>
export function createCountMinSketch<Value, Kind extends ScalarKind>(
  baseHash: BoundCountMinHash<Value, Kind>,
  rowHashes: readonly BoundCountMinHash<Value, Kind>[],
  width: number,
  initialData?: CountMinSketchData,
): InternalCountMinSketch<Value, Kind> {
  const depth = rowHashes.length
  const identity: SketchCompatibilityIdentity<'count-min-sketch'> = Object.freeze({
    kind: 'count-min-sketch',
    scalarKind: baseHash.scalarKind,
    hash: baseHash.identity,
    seedSchedule: SPLITMIX64_SEED_SCHEDULE,
    config: Object.freeze({ width, depth, counterBits: 32 }),
  })
  const data: CountMinSketchData = initialData ?? {
    counters: new Uint32Array(width * depth),
    totalWeight: 0,
  }
  const digest = new Uint32Array(2)
  const destinationColumns = new Uint32Array(depth)

  const sketch: InternalCountMinSketch<Value, Kind> = {
    kind: 'count-min-sketch',
    scalarKind: baseHash.scalarKind,
    width,
    depth,
    epsilon: Math.E / width,
    confidence: confidenceForDepth(depth),
    counterBits: 32,
    stateByteLength: data.counters.byteLength,
    seed: baseHash.identity.seed,
    seedSchedule: SPLITMIX64_SEED_SCHEDULE,

    get totalWeight(): number {
      return data.totalWeight
    },

    update(value, weight = 1): void {
      assertWeight(weight)
      if (weight === 0) {
        return
      }
      if (weight > UINT32_MAX - data.totalWeight) {
        throw new ScalarSketchInvalidInputError(
          'CAPACITY_EXCEEDED',
          'Count-Min total accepted weight would exceed the unsigned 32-bit limit',
        )
      }

      for (let row = 0; row < depth; row += 1) {
        rowHashes[row].hashInto(value, digest)
        const column = digest[0] % width
        const index = row * width + column
        if (weight > UINT32_MAX - data.counters[index]) {
          throw new ScalarSketchInvalidInputError(
            'COUNTER_OVERFLOW',
            'Count-Min destination counter would exceed the unsigned 32-bit limit',
          )
        }
        destinationColumns[row] = column
      }

      for (let row = 0; row < depth; row += 1) {
        data.counters[row * width + destinationColumns[row]] += weight
      }
      data.totalWeight += weight
    },

    estimate(value): number {
      let estimate = UINT32_MAX
      for (let row = 0; row < depth; row += 1) {
        rowHashes[row].hashInto(value, digest)
        const column = digest[0] % width
        estimate = Math.min(estimate, data.counters[row * width + column])
      }
      return estimate
    },

    merge(other): void {
      const otherState = readInternalState<'count-min-sketch', CountMinSketchData>(other, 'count-min-sketch')
      assertSketchesCompatible(identity, otherState.identity)

      if (otherState.data.totalWeight > UINT32_MAX - data.totalWeight) {
        throw new ScalarSketchInvalidInputError(
          'CAPACITY_EXCEEDED',
          'Merged Count-Min total accepted weight would exceed the unsigned 32-bit limit',
        )
      }
      for (let index = 0; index < data.counters.length; index += 1) {
        if (otherState.data.counters[index] > UINT32_MAX - data.counters[index]) {
          throw new ScalarSketchInvalidInputError(
            'COUNTER_OVERFLOW',
            'Merged Count-Min counter would exceed the unsigned 32-bit limit',
          )
        }
      }

      for (let index = 0; index < data.counters.length; index += 1) {
        data.counters[index] += otherState.data.counters[index]
      }
      data.totalWeight += otherState.data.totalWeight
    },

    reduce(targetWidth, targetDepth): InternalCountMinSketch<Value, Kind> {
      assertReductionTarget(targetWidth, targetDepth, width, depth)

      const targetCounters = new Uint32Array(targetWidth * targetDepth)
      for (let row = 0; row < targetDepth; row += 1) {
        const sourceOffset = row * width
        const targetOffset = row * targetWidth
        for (let sourceColumn = 0; sourceColumn < width; sourceColumn += 1) {
          targetCounters[targetOffset + (sourceColumn % targetWidth)] += data.counters[sourceOffset + sourceColumn]
        }
      }

      return createCountMinSketch(baseHash, rowHashes.slice(0, targetDepth), targetWidth, {
        counters: targetCounters,
        totalWeight: data.totalWeight,
      })
    },
  }

  attachInternalState(sketch, { family: 'count-min-sketch', identity, data })
  return Object.freeze(sketch)
}

function confidenceForDepth(depth: number): number {
  return 1 - Math.exp(-depth)
}

function assertWeight(weight: number): void {
  if (!Number.isInteger(weight) || weight < 0 || weight > UINT32_MAX) {
    throw new ScalarSketchInvalidInputError('INVALID_WEIGHT', 'Count-Min weight must be an unsigned 32-bit integer')
  }
}

function assertReductionTarget(
  targetWidth: number,
  targetDepth: number,
  sourceWidth: number,
  sourceDepth: number,
): void {
  if (
    !Number.isSafeInteger(targetWidth) ||
    targetWidth < MIN_REDUCIBLE_WIDTH ||
    targetWidth > sourceWidth ||
    sourceWidth % targetWidth !== 0 ||
    !Number.isInteger(targetDepth) ||
    targetDepth < 1 ||
    targetDepth > sourceDepth
  ) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_REDUCTION',
      'Count-Min reduction requires a constructible divisor width and a prefix depth no larger than the source',
    )
  }
}
