import { arrayDeque } from './array-deque'
import type { DequeFactory, DequeKind } from './deque'
import { float64ArrayDeque } from './float64-array-deque'

/**
 * Every deque layout, keyed by the `kind` a deque built from it reports.
 *
 * Iterate this table instead of naming factories one by one: a property
 * sweep, a benchmark, or a caller comparing layouts covers every entry, and a
 * layout added to `DEQUE_KINDS` fails to typecheck until it is enrolled here
 * too. The table's signature is the one both layouts share, over number
 * elements; call `arrayDeque` directly for any other element type.
 */
export const __DEQUE_LAYOUTS: Readonly<Record<DequeKind, DequeFactory>> = Object.freeze({
  array: arrayDeque,
  'float64-array': float64ArrayDeque,
})
