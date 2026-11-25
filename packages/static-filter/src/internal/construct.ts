import { xxh64 } from 'knotkit/hash'

import { StaticFilterInvalidInputError } from '../errors'
import type { StaticFilter, StaticFilterKind, StaticFilterOptions } from '../static-filter'
import { type Fingerprints, MAX_ATTEMPTS, MAX_KEYS, attemptSeedOf, containsHash, fuseGeometry, placeKeys } from './fuse'
import { type StaticFilterState, staticFilterState } from './state'
import { assertIterable, assertKey, resolveSeed } from './validation'

/** Bits in one fingerprint of each kind. */
export const FINGERPRINT_BITS: Readonly<Record<StaticFilterKind, 8 | 16>> = Object.freeze({
  'binary-fuse-8': 8,
  'binary-fuse-16': 16,
})

/**
 * Allocate a zeroed fingerprint array of `length` slots for `kind`.
 *
 * @throws {StaticFilterInvalidInputError} With `MAX_CAPACITY_EXCEEDED` when the runtime refuses the allocation.
 */
export function allocateFingerprints(kind: StaticFilterKind, length: number): Fingerprints {
  try {
    return FINGERPRINT_BITS[kind] === 8 ? new Uint8Array(length) : new Uint16Array(length)
  } catch {
    throw new StaticFilterInvalidInputError(
      'MAX_CAPACITY_EXCEEDED',
      `The runtime refused a ${FINGERPRINT_BITS[kind]}-bit fingerprint array of ${length} slots`,
    )
  }
}

/**
 * Hash every key under `seed` and return the distinct hashes as `(high, low)` halves, in first-seen order.
 *
 * Duplicates are dropped through an open-addressing table indexed by the low hash bits, which are already uniform,
 * so the pass is O(n) and allocates no `bigint`. The order of the result does not matter: the peel and the assignment
 * depend only on the set of hashes, which is why the same keys in any order build identical filters.
 */
function distinctHashes(keys: Iterable<Uint8Array>, seed: bigint): { high: Uint32Array; low: Uint32Array } {
  assertIterable(keys)
  const hasher = xxh64(seed)
  const words = new Uint32Array(2)
  const highs: number[] = []
  const lows: number[] = []
  let index = 0
  for (const key of keys) {
    assertKey(key, `Key ${index}`)
    hasher.bytesInto(key, words)
    highs.push(words[1])
    lows.push(words[0])
    index += 1
  }

  let tableLength = 2
  while (tableLength < 2 * highs.length) {
    tableLength *= 2
  }
  const tableMask = tableLength - 1
  // Slot `s` holds 1 + the index of the first key whose hash landed there, or 0 when empty.
  const table = new Uint32Array(tableLength)
  const high = new Uint32Array(highs.length)
  const low = new Uint32Array(highs.length)
  let distinct = 0
  for (let read = 0; read < highs.length; read += 1) {
    let slot = lows[read] & tableMask
    let duplicate = false
    while (table[slot] !== 0) {
      const seen = table[slot] - 1
      if (high[seen] === highs[read] && low[seen] === lows[read]) {
        duplicate = true
        break
      }
      slot = (slot + 1) & tableMask
    }
    if (!duplicate) {
      high[distinct] = highs[read]
      low[distinct] = lows[read]
      distinct += 1
      table[slot] = distinct
    }
  }
  if (distinct > MAX_KEYS) {
    throw new StaticFilterInvalidInputError(
      'MAX_CAPACITY_EXCEEDED',
      `A static filter holds at most ${MAX_KEYS} distinct keys, received ${distinct}`,
    )
  }
  return { high: high.subarray(0, distinct), low: low.subarray(0, distinct) }
}

/** Build a filter of `kind` from keys, trying successive attempt seeds until the hypergraph peels. */
export function buildStaticFilter(
  kind: StaticFilterKind,
  keys: Iterable<Uint8Array>,
  options: StaticFilterOptions | undefined,
): StaticFilter {
  const seed = resolveSeed(options?.seed)
  const { high, low } = distinctHashes(keys, seed)
  const geometry = fuseGeometry(high.length)
  const fingerprints = allocateFingerprints(kind, geometry.arrayLength)
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const attemptSeed = attemptSeedOf(seed, attempt)
    if (placeKeys(high, low, attemptSeed, geometry, fingerprints)) {
      return constructStaticFilter(kind, high.length, { seed, attemptSeed, geometry, fingerprints })
    }
  }
  throw new StaticFilterInvalidInputError(
    'CONSTRUCTION_FAILED',
    `${high.length} distinct keys did not peel in ${MAX_ATTEMPTS} attempts`,
  )
}

/**
 * Wrap built or validated state in the public contract and attach it for the serializer.
 *
 * The factories and the decoder both construct through this one place, so a filter that reaches a caller always
 * carries readable state and is never assembled two different ways.
 */
export function constructStaticFilter(kind: StaticFilterKind, size: number, state: StaticFilterState): StaticFilter {
  const { seed, attemptSeed, geometry, fingerprints } = state
  const fingerprintBits = FINGERPRINT_BITS[kind]
  const fingerprintMask = fingerprintBits === 8 ? 0xff : 0xffff
  const seedHigh = Number(attemptSeed >> 32n)
  const seedLow = Number(attemptSeed & 0xffff_ffffn)
  const hasher = xxh64(seed)
  const words = new Uint32Array(2)

  const mightContain = (key: Uint8Array): boolean => {
    assertKey(key, 'mightContain key')
    if (size === 0) {
      return false
    }
    hasher.bytesInto(key, words)
    return containsHash(words[1], words[0], seedHigh, seedLow, geometry, fingerprints, fingerprintMask)
  }

  const filter: StaticFilter = {
    kind,
    size,
    byteLength: fingerprints.byteLength,
    fingerprintBits,
    falsePositiveRateEstimate: size === 0 ? 0 : 2 ** -fingerprintBits,
    mightContain,
  }
  staticFilterState.attach(filter, state)
  return Object.freeze(filter)
}
