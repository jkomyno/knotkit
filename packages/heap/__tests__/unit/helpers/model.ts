import type { Order } from 'src'

/**
 * Reference model for the heap property tests, backed by a plain array that
 * sorts on demand.
 *
 * Every operation copies the stored values and sorts them under the
 * structure's *effective* order — the base order for min kinds,
 * `reverseOrder(base)` for max kinds — so `peek` and `pop` are textbook
 * "sort, take the first element" definitions. That costs O(n log n) per
 * operation, which is exactly what real heaps exist to avoid, but it is
 * obviously correct by inspection, which is the only property an oracle
 * needs.
 *
 * `Array#toSorted` is stable per specification, so equal elements keep
 * insertion order in a sorted copy — the model's tiebreak. Comparisons
 * against a real structure never rely on that order, because ties are
 * contractually unstable (R10): the properties compare multisets.
 */
export interface ReferenceHeap<T> {
  /** Number of elements currently held. */
  readonly size: number
  /** Return `true` when no elements are held. */
  isEmpty(): boolean
  /**
   * Return the extreme element under the effective order.
   *
   * @throws {Error} When the model is empty.
   */
  peek(): T
  /**
   * Remove and return the extreme element under the effective order.
   *
   * @throws {Error} When the model is empty.
   */
  pop(): T
  /** Insert an element. */
  push(value: T): void
  /** Remove every element, returning them in the effective order's direction. */
  drain(): T[]
}

/** Create a {@link ReferenceHeap} ordered by the structure's effective order. */
export function referenceHeap<T>(order: Order<T>): ReferenceHeap<T> {
  const values: T[] = []

  const sortedCopy = (): T[] => [...values].toSorted((self, that) => order(self, that))

  const pop = (): T => {
    const sorted = sortedCopy()

    if (sorted.length === 0) {
      throw new Error('Reference heap is empty')
    }

    const extreme = sorted[0]

    // Remove the first stored occurrence: duplicates are interchangeable,
    // so any equal element serves, and this keeps `values` a live multiset.
    values.splice(values.indexOf(extreme), 1)

    return extreme
  }

  return {
    get size(): number {
      return values.length
    },

    isEmpty(): boolean {
      return values.length === 0
    },

    peek(): T {
      const sorted = sortedCopy()

      if (sorted.length === 0) {
        throw new Error('Reference heap is empty')
      }

      return sorted[0]
    },

    pop,

    push(value: T): void {
      values.push(value)
    },

    drain(): T[] {
      const drained = sortedCopy()
      values.length = 0

      return drained
    },
  }
}

/**
 * Reduce two sequences to their canonical sorted-string forms and compare,
 * so two sequences holding the same multiset compare equal regardless of
 * the order each happened to extract ties in.
 *
 * Values are canonicalized through `JSON.stringify` of each element. The
 * property suites generate numbers from a small integer domain, where that
 * form is exact.
 */
export function sameMultiset(left: readonly number[], right: readonly number[], order: Order<number>): boolean {
  const canonical = (values: readonly number[]): string =>
    JSON.stringify([...values].toSorted((self, that) => order(self, that)))

  return canonical(left) === canonical(right)
}
