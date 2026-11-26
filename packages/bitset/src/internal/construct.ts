import type { Bitset } from '../bitset'
import { foldChunks } from './chunks'
import { createBitset, fieldKernel, stageIds, type BitsetKernel } from './kernel'
import { bitsetState } from './state'

/**
 * Wrap a layout's kernel in the public contract, attach the state the
 * package's own readers need, and seed it from `items`.
 *
 * Both factories and the decoder construct through this one place, so an object
 * that reaches a caller always carries readable state and a single layout is
 * never assembled two different ways.
 *
 * @param kernel - The container operations the bitset wraps.
 * @param label - The factory name, for an `INVALID_ID` message about an item.
 * @param items - Ids to add before the bitset is returned; a package `Bitset` is copied container by container.
 */
export function constructBitset(kernel: BitsetKernel, label: string, items?: Iterable<number>): Bitset {
  const bitset = createBitset(kernel)

  bitsetState.attach(bitset, { kernel })

  if (items !== undefined) {
    const other = fieldKernel(items)

    if (other === undefined) {
      kernel.addIds(stageIds(items, `${label} items`))
    } else {
      foldChunks(other.source(), kernel.applyChunkUnion)
    }
  }

  return Object.freeze(bitset)
}
