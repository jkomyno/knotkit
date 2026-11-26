import { OrderedMapInvalidInputError } from './errors'

/** Resolve a possibly negative position against `size`, rejecting a noninteger or out-of-range one. */
export function resolvePosition(position: number, size: number): number {
  const index = position < 0 ? size + position : position

  if (!Number.isInteger(position) || index < 0 || index >= size) {
    throw new OrderedMapInvalidInputError('INVALID_INDEX', 'position must address a stored entry')
  }

  return index
}

/**
 * Wrap a step function as an entry iterator that refuses to advance once `revision()` moves past `expected`. Like a
 * generator, an iterator that finished or threw stays exhausted.
 */
export function entryIterator<K, V>(
  revision: () => number,
  step: () => readonly [K, V] | undefined,
): IterableIterator<readonly [K, V]> {
  const expected = revision()

  let done = false
  const iterator: IterableIterator<readonly [K, V]> = {
    next() {
      if (done) {
        return { done: true, value: undefined }
      }

      // A throwing comparison also exhausts the walk.
      done = true

      if (revision() !== expected) {
        throw new OrderedMapInvalidInputError('MODIFIED_DURING_ITERATION', 'map changed during iteration')
      }

      const entry = step()

      if (entry === undefined) {
        return { done: true, value: undefined }
      }

      done = false
      return { done: false, value: entry }
    },
    return(value?: unknown) {
      done = true
      return { done: true, value }
    },
    [Symbol.iterator]: () => iterator,
  }

  return iterator
}
