import { splitmix32 } from '@knotkit/prng'

/** Generate a deterministic pseudo-random integer array using splitmix32. */
export function randomArray(n: number, seed = 42): number[] {
  const rng = splitmix32(seed)
  const arr: number[] = []
  for (let i = 0; i < n; i++) {
    arr.push((rng() * 0x1_0000_0000) | 0)
  }
  return arr
}
