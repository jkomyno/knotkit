import type { AnyHashIdentity } from '@knotkit/hash'
import type { MinHashMetadata, MinHashOptions } from '../minhash'
import { ScalarSketchInvalidInputError } from '../errors'
import { assertSketchesCompatible, SPLITMIX64_SEED_SCHEDULE } from './compatibility'
import type { ScalarKind, SketchCompatibilityIdentity } from './compatibility'
import type { BoundBytesHash, BoundStringHash, BoundUint32Hash, BoundUint64Hash } from './hash'
import { attachInternalState, readInternalState } from './state'
import {
  DEFAULT_HASH_SEED,
  DEFAULT_MINHASH_SIGNATURE_SIZE,
  MINHASH_MIN_SIGNATURE_SIZE,
  assertMinHashSignatureSize,
  checkedStateByteLength,
} from './validation'

const UINT32_MAX = 0xffff_ffff
const WORDS_PER_COORDINATE = 2
const BYTES_PER_COORDINATE = WORDS_PER_COORDINATE * Uint32Array.BYTES_PER_ELEMENT
const MAXIMUM_STANDARD_ERROR_FACTOR = 0.5

/** The v1 SplitMix64 domain, encoded as the bytes `MINHASH` followed by version byte 1. */
export const MINHASH_SEED_DOMAIN = 0x4d49_4e48_4153_4801n

export interface MinHashData {
  readonly signatureWords: Uint32Array
  observed: boolean
}

export interface ResolvedMinHashOptions {
  readonly signatureSize: number
  readonly seed: bigint
}

interface BoundMinHash<Value, Kind extends ScalarKind> {
  readonly scalarKind: Kind
  readonly identity: AnyHashIdentity
  readonly hashInto: (input: Value, out: Uint32Array) => void
}

interface InternalMinHash<Value, Kind extends ScalarKind> extends MinHashMetadata {
  readonly scalarKind: Kind
  readonly snapshot: () => Uint32Array
  update: (value: Value) => void
  similarity: (other: InternalMinHash<Value, Kind>) => number
  merge: (other: InternalMinHash<Value, Kind>) => void
  reduce: (targetSignatureSize: number) => InternalMinHash<Value, Kind>
}

/** Resolve and validate the construction fields owned by MinHash. */
export function resolveMinHashOptions(options: MinHashOptions): ResolvedMinHashOptions {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new ScalarSketchInvalidInputError('INVALID_SIGNATURE_SIZE', 'MinHash options must be an object')
  }

  const signatureSize = assertMinHashSignatureSize(options.signatureSize ?? DEFAULT_MINHASH_SIGNATURE_SIZE)
  checkedStateByteLength(signatureSize, BYTES_PER_COORDINATE, 'MinHash')

  return { signatureSize, seed: options.seed ?? DEFAULT_HASH_SEED }
}

export function createMinHash(
  baseHash: BoundStringHash,
  coordinateHashes: readonly BoundStringHash[],
): InternalMinHash<string, 'string'>
export function createMinHash(
  baseHash: BoundBytesHash,
  coordinateHashes: readonly BoundBytesHash[],
): InternalMinHash<Uint8Array, 'bytes'>
export function createMinHash(
  baseHash: BoundUint32Hash,
  coordinateHashes: readonly BoundUint32Hash[],
): InternalMinHash<number, 'uint32'>
export function createMinHash(
  baseHash: BoundUint64Hash,
  coordinateHashes: readonly BoundUint64Hash[],
): InternalMinHash<bigint, 'uint64'>
export function createMinHash<Value, Kind extends ScalarKind>(
  baseHash: BoundMinHash<Value, Kind>,
  coordinateHashes: readonly BoundMinHash<Value, Kind>[],
  initialData?: MinHashData,
): InternalMinHash<Value, Kind>
export function createMinHash<Value, Kind extends ScalarKind>(
  baseHash: BoundMinHash<Value, Kind>,
  coordinateHashes: readonly BoundMinHash<Value, Kind>[],
  initialData?: MinHashData,
): InternalMinHash<Value, Kind> {
  const signatureSize = coordinateHashes.length
  const identity: SketchCompatibilityIdentity<'minhash'> = Object.freeze({
    kind: 'minhash',
    scalarKind: baseHash.scalarKind,
    hash: baseHash.identity,
    seedSchedule: SPLITMIX64_SEED_SCHEDULE,
    config: Object.freeze({ signatureSize }),
  })
  const data = initialData ?? createEmptyData(signatureSize)
  const digest = new Uint32Array(WORDS_PER_COORDINATE)

  const sketch: InternalMinHash<Value, Kind> = {
    kind: 'minhash',
    scalarKind: baseHash.scalarKind,
    signatureSize,
    stateByteLength: data.signatureWords.byteLength,
    maximumStandardError: MAXIMUM_STANDARD_ERROR_FACTOR / Math.sqrt(signatureSize),
    seed: baseHash.identity.seed,
    seedSchedule: SPLITMIX64_SEED_SCHEDULE,
    snapshot: () => data.signatureWords.slice(),

    update(value): void {
      for (let coordinate = 0; coordinate < signatureSize; coordinate += 1) {
        coordinateHashes[coordinate].hashInto(value, digest)
        const offset = coordinate * WORDS_PER_COORDINATE
        if (isLess(digest[0], digest[1], data.signatureWords[offset], data.signatureWords[offset + 1])) {
          data.signatureWords[offset] = digest[0]
          data.signatureWords[offset + 1] = digest[1]
        }
      }
      data.observed = true
    },

    similarity(other): number {
      const otherState = readInternalState<'minhash', MinHashData>(other, 'minhash')
      assertSketchesCompatible(identity, otherState.identity)

      if (!data.observed || !otherState.data.observed) {
        return data.observed === otherState.data.observed ? 1 : 0
      }

      let equalCoordinates = 0
      for (let coordinate = 0; coordinate < signatureSize; coordinate += 1) {
        const offset = coordinate * WORDS_PER_COORDINATE
        if (
          data.signatureWords[offset] === otherState.data.signatureWords[offset] &&
          data.signatureWords[offset + 1] === otherState.data.signatureWords[offset + 1]
        ) {
          equalCoordinates += 1
        }
      }
      return equalCoordinates / signatureSize
    },

    merge(other): void {
      const otherState = readInternalState<'minhash', MinHashData>(other, 'minhash')
      assertSketchesCompatible(identity, otherState.identity)

      if (other === sketch) {
        return
      }

      for (let coordinate = 0; coordinate < signatureSize; coordinate += 1) {
        const offset = coordinate * WORDS_PER_COORDINATE
        const sourceLow = otherState.data.signatureWords[offset]
        const sourceHigh = otherState.data.signatureWords[offset + 1]
        if (isLess(sourceLow, sourceHigh, data.signatureWords[offset], data.signatureWords[offset + 1])) {
          data.signatureWords[offset] = sourceLow
          data.signatureWords[offset + 1] = sourceHigh
        }
      }
      data.observed ||= otherState.data.observed
    },

    reduce(targetSignatureSize): InternalMinHash<Value, Kind> {
      assertReductionTarget(targetSignatureSize, signatureSize)

      return createMinHash(baseHash, coordinateHashes.slice(0, targetSignatureSize), {
        signatureWords: data.signatureWords.slice(0, targetSignatureSize * WORDS_PER_COORDINATE),
        observed: data.observed,
      })
    },
  }

  attachInternalState(sketch, { family: 'minhash', identity, data })
  return Object.freeze(sketch)
}

function createEmptyData(signatureSize: number): MinHashData {
  const signatureWords = new Uint32Array(signatureSize * WORDS_PER_COORDINATE)
  signatureWords.fill(UINT32_MAX)
  return { signatureWords, observed: false }
}

function isLess(leftLow: number, leftHigh: number, rightLow: number, rightHigh: number): boolean {
  return leftHigh < rightHigh || (leftHigh === rightHigh && leftLow < rightLow)
}

function assertReductionTarget(targetSignatureSize: number, sourceSignatureSize: number): void {
  if (
    !Number.isInteger(targetSignatureSize) ||
    targetSignatureSize < MINHASH_MIN_SIGNATURE_SIZE ||
    targetSignatureSize > sourceSignatureSize ||
    !Number.isInteger(Math.log2(targetSignatureSize))
  ) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_REDUCTION',
      `MinHash reduction size must be a supported power of two from ${MINHASH_MIN_SIGNATURE_SIZE} through the current signature size`,
    )
  }
}
