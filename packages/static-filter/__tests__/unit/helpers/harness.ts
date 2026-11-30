import { xxh64 } from 'knotkit/hash'
import { type LayoutRows, layoutRows } from 'knotkit/testing'
import { inspectEnvelope } from 'knotkit/wire'
import { expect } from 'bun:test'
import {
  STATIC_FILTER_KINDS,
  __STATIC_FILTER_LAYOUTS,
  type StaticFilterFactory,
  type StaticFilterInvalidInputErrorCode,
  type StaticFilterKind,
  type StaticFilterParseErrorCode,
} from '../../../src'

export const factories: LayoutRows<StaticFilterKind, StaticFilterFactory> = layoutRows(
  STATIC_FILTER_KINDS,
  __STATIC_FILTER_LAYOUTS,
)

export const PARAMETERS_SECTION = 1
export const FINGERPRINTS_SECTION = 2

export function invalidInput(code: StaticFilterInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/static-filter', _tag: 'InvalidInputError', code })
}

export function parseFailure(code: StaticFilterParseErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/static-filter', _tag: 'ParseError', code })
}

const encoder = new TextEncoder()

export function utf8(value: string): Uint8Array {
  return encoder.encode(value)
}

/** `count` distinct keys `${prefix}${index}`. */
export function keys(count: number, prefix = 'key-'): Uint8Array[] {
  return Array.from({ length: count }, (_, index) => utf8(`${prefix}${index}`))
}

/** The number of distinct byte strings in `values`, the `size` a filter built from them reports. */
export function distinctCount(values: readonly Uint8Array[]): number {
  return new Set(values.map((value) => value.join(','))).size
}

/** The seeds, geometry, and fingerprints an artifact carries, read independently of the decoder. */
export interface ArtifactFields {
  readonly seed: bigint
  readonly attemptSeed: bigint
  readonly size: number
  readonly segmentLength: number
  readonly segmentCountLength: number
  readonly fingerprints: readonly number[]
}

export function artifactFields(bytes: Uint8Array, fingerprintBits: 8 | 16): ArtifactFields {
  const { sections } = inspectEnvelope(bytes)
  const parameters = sections.find((section) => section.tag === PARAMETERS_SECTION)?.bytes ?? new Uint8Array(28)
  const slots = sections.find((section) => section.tag === FINGERPRINTS_SECTION)?.bytes ?? new Uint8Array(0)
  const view = new DataView(parameters.buffer, parameters.byteOffset, parameters.byteLength)
  const slotView = new DataView(slots.buffer, slots.byteOffset, slots.byteLength)
  const width = fingerprintBits / 8

  return {
    seed: view.getBigUint64(0, true),
    attemptSeed: view.getBigUint64(8, true),
    size: view.getUint32(16, true),
    segmentLength: view.getUint32(20, true),
    segmentCountLength: view.getUint32(24, true),
    fingerprints: Array.from({ length: slots.byteLength / width }, (_, slot) =>
      width === 1 ? slotView.getUint8(slot) : slotView.getUint16(slot * 2, true),
    ),
  }
}

const UINT64_MASK = (1n << 64n) - 1n

function murmur64(value: bigint): bigint {
  let hash = value
  hash ^= hash >> 33n
  hash = (hash * 0xff51_afd7_ed55_8ccdn) & UINT64_MASK
  hash ^= hash >> 33n
  hash = (hash * 0xc4ce_b9fe_1a85_ec53n) & UINT64_MASK
  hash ^= hash >> 33n
  return hash
}

/**
 * The reference `binary_fuse{8,16}_contain` of Graf and Lemire's C implementation, transcribed with `bigint`
 * arithmetic so it shares no 64-bit emulation with the package.
 */
export function referenceContains(fields: ArtifactFields, fingerprintBits: 8 | 16, key: Uint8Array): boolean {
  if (fields.size === 0) {
    return false
  }

  const mask = (1n << BigInt(fingerprintBits)) - 1n
  const segmentLength = BigInt(fields.segmentLength)
  const hash = murmur64((xxh64(fields.seed).bytes(key) + fields.attemptSeed) & UINT64_MASK)
  const first = (hash * BigInt(fields.segmentCountLength)) >> 64n
  const second = (first + segmentLength) ^ ((hash >> 18n) & (segmentLength - 1n))
  const third = (first + 2n * segmentLength) ^ (hash & (segmentLength - 1n))
  const slots = fields.fingerprints
  const fingerprint = (hash ^ (hash >> 32n)) & mask

  return (
    (fingerprint ^ BigInt(slots[Number(first)]) ^ BigInt(slots[Number(second)]) ^ BigInt(slots[Number(third)])) === 0n
  )
}

export { captureError } from 'knotkit/testing'
