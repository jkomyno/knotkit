import type { Bitset } from '../bitset'
import { createBitset, type BitsetKernel } from './kernel'
import { bitsetState } from './state'

/**
 * Wrap a layout's kernel in the public contract and attach the state the
 * package's own readers need.
 *
 * Both factories and the decoder construct through this one place, so an object
 * that reaches a caller always carries readable state and a single layout is
 * never assembled two different ways.
 *
 * @param kernel - The container operations the bitset wraps.
 */
export function constructBitset(kernel: BitsetKernel): Bitset {
  const bitset = createBitset(kernel)
  bitsetState.attach(bitset, { kernel })
  return Object.freeze(bitset)
}
