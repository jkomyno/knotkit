import type { Bitset, BitsetOptions } from './bitset'
import { createRoaringStorage } from './internal/roaring-storage'
import { constructBitset } from './internal/construct'
import { bitsetState } from './internal/state'
import { assertId } from './internal/validation'

/**
 * A bitset of unsigned 32-bit ids over 65,536-id chunks, each a sorted id array
 * or an 8 KB bitmap.
 *
 * This is the recommended layout: memory follows the ids actually stored, so a
 * caller that does not yet know how far its ids range does not pay for the span.
 * Chunked containers also make `isDisjointFrom` and `intersectionSize` stop at
 * the first chunk that decides them.
 *
 * @param options - Optional `items`, added as if by `add`.
 *
 * @throws {BitsetInvalidInputError} With code `INVALID_ID` when an item is not in `0 … BITSET_MAX_ID`.
 *
 * @example
 * ```ts
 * const seen = roaringBitset({ items: [3, 65_536] })
 * seen.has(3) // true
 * seen.size // 2
 * ```
 */
export function roaringBitset(options?: BitsetOptions): Bitset {
  const kernel = createRoaringStorage()
  const bitset = constructBitset(kernel)
  const items = options?.items
  if (items !== undefined) {
    if (bitsetState.stateOf(items) !== undefined) {
      bitset.addAll(items)
    } else {
      for (const item of items) kernel.add(assertId(item, 'roaringBitset items'))
    }
  }

  return bitset
}
