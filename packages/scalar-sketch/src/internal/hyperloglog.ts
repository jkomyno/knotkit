import type { AnyHashIdentity } from 'knotkit/hash'
import type { HyperLogLogMetadata, HyperLogLogOptions } from '../hyperloglog'
import { ScalarSketchInvalidInputError } from '../errors'
import { assertSketchesCompatible, SINGLE_SEED_SCHEDULE } from './compatibility'
import type { ScalarKind, SketchCompatibilityIdentity } from './compatibility'
import { bindScalarHash } from './hash'
import { attachInternalState, readInternalState } from './state'
import {
  DEFAULT_HASH_SEED,
  DEFAULT_HYPERLOGLOG_PRECISION,
  HYPERLOGLOG_MIN_PRECISION,
  assertHyperLogLogPrecision,
  checkedStateByteLength,
} from './validation'

const HASH_BITS = 64
const BYTES_PER_REGISTER = Uint8Array.BYTES_PER_ELEMENT
const ALPHA_INFINITY = 1 / (2 * Math.log(2))
const RELATIVE_STANDARD_ERROR_CONSTANT = 1.04

export interface HyperLogLogData {
  readonly registers: Uint8Array
}

interface ResolvedHyperLogLogOptions {
  readonly precision: number
  readonly seed: bigint
}

interface BoundHyperLogLogHash<Value, Kind extends ScalarKind> {
  readonly scalarKind: Kind
  readonly identity: AnyHashIdentity
  readonly hashInto: (input: Value, out: Uint32Array) => void
}

interface InternalHyperLogLog<Value, Kind extends ScalarKind> extends HyperLogLogMetadata {
  readonly scalarKind: Kind
  update: (value: Value) => void
  merge: (other: InternalHyperLogLog<Value, Kind>) => void
  reduce: (targetPrecision: number) => InternalHyperLogLog<Value, Kind>
}

/** Resolve and validate the construction fields owned by HyperLogLog. */
export function resolveHyperLogLogOptions(options: HyperLogLogOptions): ResolvedHyperLogLogOptions {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new ScalarSketchInvalidInputError('INVALID_PRECISION', 'HyperLogLog options must be an object')
  }

  const precision = assertHyperLogLogPrecision(options.precision ?? DEFAULT_HYPERLOGLOG_PRECISION)

  checkedStateByteLength(2 ** precision, BYTES_PER_REGISTER, 'HyperLogLog')

  return { precision, seed: options.seed ?? DEFAULT_HASH_SEED }
}

type HyperLogLogByScalarKind = {
  readonly string: InternalHyperLogLog<string, 'string'>
  readonly bytes: InternalHyperLogLog<Uint8Array, 'bytes'>
  readonly uint32: InternalHyperLogLog<number, 'uint32'>
  readonly uint64: InternalHyperLogLog<bigint, 'uint64'>
}

export function buildHyperLogLog<Kind extends ScalarKind>(
  scalarKind: Kind,
  options: ResolvedHyperLogLogOptions,
  initialData?: HyperLogLogData,
): HyperLogLogByScalarKind[Kind]

export function buildHyperLogLog(
  scalarKind: ScalarKind,
  { precision, seed }: ResolvedHyperLogLogOptions,
  initialData?: HyperLogLogData,
): HyperLogLogByScalarKind[ScalarKind] {
  switch (scalarKind) {
    case 'string':
      return createHyperLogLog(bindScalarHash('string', seed), precision, initialData)
    case 'bytes':
      return createHyperLogLog(bindScalarHash('bytes', seed), precision, initialData)
    case 'uint32':
      return createHyperLogLog(bindScalarHash('uint32', seed), precision, initialData)
    case 'uint64':
      return createHyperLogLog(bindScalarHash('uint64', seed), precision, initialData)
  }
}

function createHyperLogLog<Value, Kind extends ScalarKind>(
  hash: BoundHyperLogLogHash<Value, Kind>,
  precision: number,
  initialData?: HyperLogLogData,
): InternalHyperLogLog<Value, Kind> {
  const registerCount = 2 ** precision
  const identity: SketchCompatibilityIdentity<'hyperloglog'> = Object.freeze({
    kind: 'hyperloglog',
    scalarKind: hash.scalarKind,
    hash: hash.identity,
    seedSchedule: SINGLE_SEED_SCHEDULE,
    config: Object.freeze({ precision, indexBits: 'high', rankBits: 'remaining' }),
  })
  const data: HyperLogLogData = initialData ?? { registers: new Uint8Array(registerCount) }
  const digest = new Uint32Array(2)

  // Repeated reads of unchanged state reuse the exact estimator result.
  // This derived value is private and never enters serialized state.
  let cachedEstimate: number | undefined

  const sketch: InternalHyperLogLog<Value, Kind> = {
    kind: 'hyperloglog',
    scalarKind: hash.scalarKind,
    precision,
    registerCount,
    stateByteLength: registerCount * BYTES_PER_REGISTER,
    estimator: 'ertl-improved-raw',
    relativeStandardError: RELATIVE_STANDARD_ERROR_CONSTANT / Math.sqrt(registerCount),
    seed: hash.identity.seed,

    update(value): void {
      hash.hashInto(value, digest)

      if (updateDigest(data.registers, precision, digest[0], digest[1])) {
        cachedEstimate = undefined
      }
    },

    estimate(): number {
      cachedEstimate ??= estimateCardinality(data.registers, precision)
      return cachedEstimate
    },

    merge(other): void {
      const otherState = readInternalState<'hyperloglog', HyperLogLogData>(other, 'hyperloglog')

      assertSketchesCompatible(identity, otherState.identity)

      if (other === sketch) {
        return
      }

      let changed = false

      for (let index = 0; index < registerCount; index += 1) {
        const otherRank = otherState.data.registers[index]

        if (otherRank > data.registers[index]) {
          data.registers[index] = otherRank
          changed = true
        }
      }

      // `estimate()` is a pure function of the registers, so the cached value
      // stays exact whenever no register moved; the loop above cannot throw.
      if (changed) {
        cachedEstimate = undefined
      }
    },

    reduce(targetPrecision): InternalHyperLogLog<Value, Kind> {
      assertReductionTarget(targetPrecision, precision)

      const targetRegisters = reduceRegisters(data.registers, precision, targetPrecision)

      return createHyperLogLog(hash, targetPrecision, { registers: targetRegisters })
    },
  }

  attachInternalState(sketch, { family: 'hyperloglog', identity, data })
  return Object.freeze(sketch)
}

/**
 * Fold one digest into the register file and report whether any register
 * moved, so a no-op update leaves the cached estimate valid. `estimate()` is
 * a pure function of the registers alone, so an unchanged register file
 * always yields the identical estimate.
 */
function updateDigest(registers: Uint8Array, precision: number, low: number, high: number): boolean {
  const index = high >>> (32 - precision)
  const remainingHigh = high & (0xffff_ffff >>> precision)
  const rank = remainingHigh === 0 ? 33 - precision + Math.clz32(low) : Math.clz32(remainingHigh) - precision + 1

  if (rank > registers[index]) {
    registers[index] = rank
    return true
  }

  return false
}

function reduceRegisters(source: Uint8Array, sourcePrecision: number, targetPrecision: number): Uint8Array {
  if (sourcePrecision === targetPrecision) {
    return source.slice()
  }

  const discardedBitCount = sourcePrecision - targetPrecision
  const discardedMask = (1 << discardedBitCount) - 1
  const target = new Uint8Array(2 ** targetPrecision)

  for (let sourceIndex = 0; sourceIndex < source.length; sourceIndex += 1) {
    const sourceRank = source[sourceIndex]

    if (sourceRank === 0) {
      continue
    }

    const discarded = sourceIndex & discardedMask
    const candidate =
      discarded === 0 ? sourceRank + discardedBitCount : Math.clz32(discarded) - (32 - discardedBitCount) + 1
    const targetIndex = sourceIndex >>> discardedBitCount

    target[targetIndex] = Math.max(target[targetIndex], candidate)
  }

  return target
}

/** Otmar Ertl's improved raw estimator, Algorithm 6, without lookup tables. */
function estimateCardinality(registers: Uint8Array, precision: number): number {
  const registerCount = registers.length
  const remainingBitCount = HASH_BITS - precision
  const multiplicities = new Uint32Array(remainingBitCount + 2)

  for (const register of registers) {
    multiplicities[register] += 1
  }

  if (multiplicities[0] === registerCount) {
    return 0
  }

  let denominator = registerCount * tau(1 - multiplicities[remainingBitCount + 1] / registerCount)

  for (let rank = remainingBitCount; rank >= 1; rank -= 1) {
    denominator = 0.5 * (denominator + multiplicities[rank])
  }

  denominator += registerCount * sigma(multiplicities[0] / registerCount)

  return (ALPHA_INFINITY * registerCount * registerCount) / denominator
}

function sigma(value: number): number {
  if (value === 1) {
    return Number.POSITIVE_INFINITY
  }

  let power = value
  let multiplier = 1
  let sum = value

  while (true) {
    power *= power
    const previous = sum

    sum += power * multiplier
    multiplier *= 2

    if (sum === previous) {
      return sum
    }
  }
}

function tau(value: number): number {
  if (value === 0 || value === 1) {
    return 0
  }

  let root = value
  let multiplier = 1
  let sum = 1 - value

  while (true) {
    root = Math.sqrt(root)
    const previous = sum

    multiplier *= 0.5
    sum -= (1 - root) ** 2 * multiplier

    if (sum === previous) {
      return sum / 3
    }
  }
}

function assertReductionTarget(targetPrecision: number, sourcePrecision: number): void {
  if (
    !Number.isInteger(targetPrecision) ||
    targetPrecision < HYPERLOGLOG_MIN_PRECISION ||
    targetPrecision > sourcePrecision
  ) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_REDUCTION',
      `HyperLogLog reduction precision must be an integer from ${HYPERLOGLOG_MIN_PRECISION} through the current precision`,
    )
  }
}
