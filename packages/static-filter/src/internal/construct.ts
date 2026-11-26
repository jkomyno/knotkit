import { xxh64 } from 'knotkit/hash'

import { StaticFilterInvalidInputError } from '../errors'
import type { StaticFilter, StaticFilterKind, StaticFilterOptions } from '../static-filter'
import { allocate } from './allocate'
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
  return FINGERPRINT_BITS[kind] === 8 ? allocate(Uint8Array, length) : allocate(Uint16Array, length)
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

  let high = allocate(Uint32Array, 16)
  let low = allocate(Uint32Array, high.length)
  // Zero marks an empty slot. Other slots hold one plus an index into high and low.
  let slots = allocate(Uint32Array, 2 * high.length)
  let distinct = 0

  function findSlot(hi: number, lo: number): number {
    const mask = slots.length - 1

    let slot = lo & mask

    while (slots[slot] !== 0) {
      const index = slots[slot] - 1

      if (high[index] === hi && low[index] === lo) {
        break
      }

      slot = (slot + 1) & mask
    }

    return slot
  }

  function grow(): void {
    if (distinct === MAX_KEYS) {
      throw new StaticFilterInvalidInputError(
        'MAX_CAPACITY_EXCEEDED',
        `A static filter holds at most ${MAX_KEYS} distinct keys`,
      )
    }

    const capacity = 2 * distinct
    const nextHigh = allocate(Uint32Array, capacity)
    const nextLow = allocate(Uint32Array, capacity)

    nextHigh.set(high)
    nextLow.set(low)
    high = nextHigh
    low = nextLow
    slots = allocate(Uint32Array, 2 * capacity)

    for (let index = 0; index < distinct; index++) {
      slots[findSlot(high[index], low[index])] = index + 1
    }
  }

  let inputIndex = 0

  for (const key of keys) {
    assertKey(key, inputIndex)
    inputIndex++
    hasher.bytesInto(key, words)
    const hi = words[1]
    const lo = words[0]

    let slot = findSlot(hi, lo)

    if (slots[slot] !== 0) {
      continue
    }

    if (distinct === high.length) {
      grow()
      slot = findSlot(hi, lo)
    }

    high[distinct] = hi
    low[distinct] = lo
    distinct++
    slots[slot] = distinct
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
