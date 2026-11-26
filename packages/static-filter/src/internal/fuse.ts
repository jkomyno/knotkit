import { allocate } from './allocate'

/**
 * The 3-wise Binary Fuse filter of Graf and Lemire, "Binary Fuse Filters: Fast and Smaller Than Xor Filters" (ACM
 * Journal of Experimental Algorithmics, 2022), following the reference C implementation in
 * `FastFilter/xor_singleheader`.
 *
 * Every 64-bit quantity is carried as a `(high, low)` pair of uint32 numbers so that probing allocates nothing and
 * never touches `bigint`. The two module-level registers below receive the result of each 64-bit primitive; every
 * function here is synchronous and calls nothing the caller supplies, so nothing can interleave between a write and
 * its read.
 */

let resultHigh = 0
let resultLow = 0

/** Largest segment the reference implementation uses, 2^18 slots. */
export const MAX_SEGMENT_LENGTH = 262_144

/** The smallest segment a non-empty filter uses, 2^2 slots. */
export const MIN_SEGMENT_LENGTH = 4

/** Attempts, each under a fresh mixing seed, before construction gives up. */
export const MAX_ATTEMPTS = 100

/** The most distinct keys one filter holds, so every slot index stays below 2^31. */
export const MAX_KEYS = 0x4000_0000

/** The slot layout of one filter, a pure function of its key count. */
export interface FuseGeometry {
  /** Slots per segment: a power of two in `[4, 2^18]`, or 0 for an empty filter. */
  readonly segmentLength: number
  /** Slots that a key's first probe can land on: `segmentCount * segmentLength`. */
  readonly segmentCountLength: number
  /** Total slots: `segmentCountLength + 2 * segmentLength`. */
  readonly arrayLength: number
}

const EMPTY_GEOMETRY: FuseGeometry = Object.freeze({ segmentLength: 0, segmentCountLength: 0, arrayLength: 0 })

/**
 * The geometry the reference implementation allocates for `size` distinct keys at arity 3.
 *
 * Segment length is `2^floor(ln(size) / ln(3.33) + 2.25)`, capped at 2^18. Capacity is `size` times a factor that
 * shrinks from about 5.9 at two keys towards 1.125, and the slot count is capacity rounded up to whole segments with
 * at least three of them, so a key's three probes land in three adjacent segments.
 */
export function fuseGeometry(size: number): FuseGeometry {
  if (size === 0) {
    return EMPTY_GEOMETRY
  }

  const exponent = Math.floor(Math.log(size) / Math.log(3.33) + 2.25)
  const segmentLength = Math.min(2 ** exponent, MAX_SEGMENT_LENGTH)
  const sizeFactor = size <= 1 ? 0 : Math.max(1.125, 0.875 + (0.25 * Math.log(1_000_000)) / Math.log(size))
  const capacity = size <= 1 ? 0 : Math.round(size * sizeFactor)
  const wholeSegments = Math.ceil(capacity / segmentLength)
  const segmentCount = wholeSegments <= 2 ? 1 : wholeSegments - 2
  const segmentCountLength = segmentCount * segmentLength

  return { segmentLength, segmentCountLength, arrayLength: segmentCountLength + 2 * segmentLength }
}

/** The full 64-bit product of two uint32 values, into the result registers. */
function multiply32(left: number, right: number): void {
  const left0 = left & 0xffff
  const left1 = left >>> 16
  const right0 = right & 0xffff
  const right1 = right >>> 16
  const product00 = left0 * right0
  const product01 = left0 * right1
  const product10 = left1 * right0
  const product11 = left1 * right1
  const middle = (product00 >>> 16) + (product01 & 0xffff) + (product10 & 0xffff)

  resultLow = (((middle & 0xffff) << 16) | (product00 & 0xffff)) >>> 0
  resultHigh = (product11 + (product01 >>> 16) + (product10 >>> 16) + (middle >>> 16)) >>> 0
}

/** The 64-bit product modulo 2^64, into the result registers. */
function multiply64(leftHigh: number, leftLow: number, rightHigh: number, rightLow: number): void {
  multiply32(leftLow, rightLow)
  resultHigh = (resultHigh + Math.imul(leftHigh, rightLow) + Math.imul(leftLow, rightHigh)) >>> 0
}

/**
 * MurmurHash3's 64-bit finalizer of `key + seed` modulo 2^64, the reference `binary_fuse_mix_split`, into the result
 * registers. A bijection for a fixed seed, so distinct key hashes stay distinct.
 */
function mixSplit(keyHigh: number, keyLow: number, seedHigh: number, seedLow: number): void {
  const sumLow = keyLow + seedLow

  let low = sumLow >>> 0
  let high = (keyHigh + seedHigh + (sumLow > 0xffff_ffff ? 1 : 0)) >>> 0
  low = (low ^ (high >>> 1)) >>> 0
  multiply64(high, low, 0xff51_afd7, 0xed55_8ccd)
  high = resultHigh
  low = (resultLow ^ (high >>> 1)) >>> 0
  multiply64(high, low, 0xc4ce_b9fe, 0x1a85_ec53)
  resultLow = (resultLow ^ (resultHigh >>> 1)) >>> 0
}

/**
 * Whether a key hash passes the filter: its fingerprint XORed with its three slots is zero in the slot width.
 * Allocates nothing.
 */
export function containsHash(
  keyHigh: number,
  keyLow: number,
  seedHigh: number,
  seedLow: number,
  geometry: FuseGeometry,
  fingerprints: Fingerprints,
  fingerprintMask: number,
): boolean {
  const { segmentLength, segmentCountLength } = geometry

  mixSplit(keyHigh, keyLow, seedHigh, seedLow)
  const high = resultHigh
  const low = resultLow
  const first = firstSlot(high, low, segmentCountLength)
  const second = secondSlot(first, high, low, segmentLength)
  const third = thirdSlot(first, low, segmentLength)

  return (
    ((fingerprintOf(high, low) ^ fingerprints[first] ^ fingerprints[second] ^ fingerprints[third]) &
      fingerprintMask) ===
    0
  )
}

/** `floor(hash * bound / 2^64)` for a uint32 `bound`: the first probe, which picks the starting segment and slot. */
function firstSlot(high: number, low: number, bound: number): number {
  multiply32(low, bound)
  const carryIn = resultHigh

  multiply32(high, bound)
  return resultHigh + (resultLow + carryIn > 0xffff_ffff ? 1 : 0)
}

/** The second probe: the slot one segment past `first`, its in-segment offset XORed with hash bits 18 to 35. */
function secondSlot(first: number, high: number, low: number, segmentLength: number): number {
  return ((first + segmentLength) ^ (((low >>> 18) | (high << 14)) & (segmentLength - 1))) >>> 0
}

/** The third probe: the slot two segments past `first`, its in-segment offset XORed with hash bits 0 to 17. */
function thirdSlot(first: number, low: number, segmentLength: number): number {
  return ((first + 2 * segmentLength) ^ (low & (segmentLength - 1))) >>> 0
}

/** The fingerprint of a mixed hash before truncation to the slot width: `hash ^ (hash >> 32)`, low 32 bits. */
function fingerprintOf(high: number, low: number): number {
  return (low ^ high) >>> 0
}

const UINT64_MASK = 0xffff_ffff_ffff_ffffn
const GOLDEN_GAMMA = 0x9e37_79b9_7f4a_7c15n

/**
 * The mixing seed of construction attempt `attempt`: the `attempt + 1`-th SplitMix64 output from a counter that starts
 * at `seed`, as the reference implementation draws a fresh seed after each failed peel.
 */
export function attemptSeedOf(seed: bigint, attempt: number): bigint {
  let mixed = (seed + BigInt(attempt + 1) * GOLDEN_GAMMA) & UINT64_MASK
  mixed = ((mixed ^ (mixed >> 30n)) * 0xbf58_476d_1ce4_e5b9n) & UINT64_MASK
  mixed = ((mixed ^ (mixed >> 27n)) * 0x94d0_49bb_1331_11ebn) & UINT64_MASK
  return mixed ^ (mixed >> 31n)
}

/** The fingerprint array of one width: `Uint8Array` for 8-bit fingerprints, `Uint16Array` for 16-bit ones. */
export type Fingerprints = Uint8Array | Uint16Array

/**
 * Place distinct key hashes into `fingerprints` under `attemptSeed`, or report that the hypergraph does not peel.
 *
 * Every key adds itself to its three slots: the count, shifted left by two, and the XOR of which probe (0, 1, 2) the
 * slot is for that key, plus the XOR of the key hashes. A slot holding one key reveals that key and its probe; peeling
 * removes it from its two other slots, which may in turn hold one key. If every key peels, assigning fingerprints in
 * reverse peel order sets each key's peeled slot so its three slots XOR to its fingerprint.
 *
 * @returns Whether every key peeled; `fingerprints` is fully assigned exactly when it did.
 */
export function placeKeys(
  keyHigh: Uint32Array,
  keyLow: Uint32Array,
  attemptSeed: bigint,
  geometry: FuseGeometry,
  fingerprints: Fingerprints,
): boolean {
  const size = keyHigh.length
  const { segmentLength, segmentCountLength, arrayLength } = geometry
  const seedHigh = Number(attemptSeed >> 32n)
  const seedLow = Number(attemptSeed & 0xffff_ffffn)
  const counts = allocate(Uint32Array, arrayLength)
  const hashHigh = allocate(Uint32Array, arrayLength)
  const hashLow = allocate(Uint32Array, arrayLength)

  for (let index = 0; index < size; index += 1) {
    mixSplit(keyHigh[index], keyLow[index], seedHigh, seedLow)
    const high = resultHigh
    const low = resultLow
    const first = firstSlot(high, low, segmentCountLength)
    const second = secondSlot(first, high, low, segmentLength)
    const third = thirdSlot(first, low, segmentLength)

    counts[first] += 4
    hashHigh[first] ^= high
    hashLow[first] ^= low
    counts[second] = (counts[second] + 4) ^ 1
    hashHigh[second] ^= high
    hashLow[second] ^= low
    counts[third] = (counts[third] + 4) ^ 2
    hashHigh[third] ^= high
    hashLow[third] ^= low
  }

  const alone = allocate(Uint32Array, arrayLength)

  let queued = 0

  for (let slot = 0; slot < arrayLength; slot += 1) {
    alone[queued] = slot
    queued += counts[slot] >>> 2 === 1 ? 1 : 0
  }

  const peeledHigh = allocate(Uint32Array, size)
  const peeledLow = allocate(Uint32Array, size)
  const peeledProbe = allocate(Uint8Array, size)
  const probes = allocate(Uint32Array, 5)

  let peeled = 0

  while (queued > 0) {
    queued -= 1
    const slot = alone[queued]

    if (counts[slot] >>> 2 !== 1) {
      continue
    }

    const high = hashHigh[slot]
    const low = hashLow[slot]
    const found = counts[slot] & 3

    probes[0] = firstSlot(high, low, segmentCountLength)
    probes[1] = secondSlot(probes[0], high, low, segmentLength)
    probes[2] = thirdSlot(probes[0], low, segmentLength)
    probes[3] = probes[0]
    probes[4] = probes[1]
    peeledProbe[peeled] = found
    peeledHigh[peeled] = high
    peeledLow[peeled] = low
    peeled += 1

    for (let step = 1; step <= 2; step += 1) {
      const other = probes[found + step]

      alone[queued] = other
      queued += counts[other] >>> 2 === 2 ? 1 : 0
      counts[other] = (counts[other] - 4) ^ ((found + step) % 3)
      hashHigh[other] ^= high
      hashLow[other] ^= low
    }
  }

  if (peeled !== size) {
    return false
  }

  for (let index = size - 1; index >= 0; index -= 1) {
    const high = peeledHigh[index]
    const low = peeledLow[index]
    const found = peeledProbe[index]

    probes[0] = firstSlot(high, low, segmentCountLength)
    probes[1] = secondSlot(probes[0], high, low, segmentLength)
    probes[2] = thirdSlot(probes[0], low, segmentLength)
    probes[3] = probes[0]
    probes[4] = probes[1]
    fingerprints[probes[found]] =
      fingerprintOf(high, low) ^ fingerprints[probes[found + 1]] ^ fingerprints[probes[found + 2]]
  }

  return true
}
