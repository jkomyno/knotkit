const UINT64_MASK = 0xffff_ffff_ffff_ffffn
const SPLITMIX64_INCREMENT = 0x9e37_79b9_7f4a_7c15n

/**
 * Derive a prefix-stable sequence of unsigned 64-bit seeds.
 *
 * Version 1 initializes the SplitMix64 state as `(seed XOR domain) mod
 * 2^64`, advances it by the standard golden-ratio increment before every
 * output, then applies the standard two multiply/xor mixing rounds. A family
 * domain gives each consumer a distinct deterministic stream.
 */
export function deriveSplitMix64Seeds(seed: bigint, domain: bigint, count: number): bigint[] {
  const seeds: bigint[] = []

  let state = (seed ^ domain) & UINT64_MASK

  for (let index = 0; index < count; index += 1) {
    state = (state + SPLITMIX64_INCREMENT) & UINT64_MASK
    let mixed = state
    mixed = ((mixed ^ (mixed >> 30n)) * 0xbf58_476d_1ce4_e5b9n) & UINT64_MASK
    mixed = ((mixed ^ (mixed >> 27n)) * 0x94d0_49bb_1331_11ebn) & UINT64_MASK
    seeds.push((mixed ^ (mixed >> 31n)) & UINT64_MASK)
  }

  return seeds
}
