import type { Bitset, BitsetOptions } from './bitset'
import { createDenseStorage } from './internal/dense-storage'
import { constructBitset } from './internal/construct'
import { bitsetState } from './internal/state'
import { assertId } from './internal/validation'

/**
 * A bitset of unsigned 32-bit ids over one flat bitmap.
 *
 * One bit per possible id up to the largest stored id, with no chunk directory,
 * so it is the faster layout for a set whose ids fill a compact range — and the
 * layout whose memory follows the span rather than the content. Choose it only
 * when the largest id is known and per-id traffic dominates.
 *
 * @param options - Optional `items`, added as if by `add`.
 *
 * @throws {BitsetInvalidInputError} With code `INVALID_ID` when an item is not in `0 … BITSET_MAX_ID`.
 *
 * @example
 * ```ts
 * const visited = denseBitset({ items: [0, 2, 4] })
 * visited.size // 3
 * visited.rank(2) // 2
 * ```
 */
export function denseBitset(options?: BitsetOptions): Bitset {
  const kernel = createDenseStorage()
  const bitset = constructBitset(kernel)
  const items = options?.items
  if (items !== undefined) {
    if (bitsetState.stateOf(items) !== undefined) {
      bitset.addAll(items)
    } else {
      for (const item of items) kernel.add(assertId(item, 'denseBitset items'))
    }
  }

  return bitset
}
