/**
 * Two-way mapping between values and the dense integer indices that
 * {@link snapshotSet} stores toggle history under.
 *
 * Indices are assigned in first-registration order and never reused, so a
 * value keeps the same index for the lifetime of the registry even after it
 * is removed and re-added. That stability is what keeps iteration order fixed
 * once a value has been registered.
 *
 * Values are read back from the insertion-order array rather than from the
 * `Map`, so a `-0` value is reported exactly as it was passed in. A `Map` key
 * would have been normalized to `+0`.
 *
 * Unlike `@knotkit/disjoint-set`'s `ElementRegistry`, lookups here never
 * throw for an unregistered value: a set query on a value that was never
 * registered simply reports absent.
 */
export interface ValueRegistry<T> {
  /** Number of registered values. O(1). */
  readonly size: number
  /** Return `true` when the value is registered. O(1) average. */
  has(value: T): boolean
  /** Return the index assigned to the value, or `undefined` when it is unregistered. O(1) average. */
  indexOf(value: T): number | undefined
  /** Return the value assigned to the index. O(1). */
  valueAt(index: number): T
  /** Assign the next free index to the value and return it. O(1) amortized. */
  register(value: T): number
  /**
   * Iterate over the values registered at the moment of the call, in
   * first-registration order. O(1) per step. Values registered later are not
   * visited, so registering during iteration terminates the walk.
   */
  values(): IterableIterator<T>
}

/**
 * Yield the first `count` entries of an array that only ever grows. Taking
 * `count` as an argument freezes the bound when the generator is created
 * rather than when it is first advanced.
 */
function* takeFirst<T>(source: readonly T[], count: number): IterableIterator<T> {
  for (let index = 0; index < count; index += 1) {
    yield source[index]
  }
}

/** Create an empty {@link ValueRegistry}. */
export function createValueRegistry<T>(): ValueRegistry<T> {
  const indexByValue = new Map<T, number>()
  const values: T[] = []

  return {
    get size(): number {
      return values.length
    },

    has(value: T): boolean {
      return indexByValue.has(value)
    },

    indexOf(value: T): number | undefined {
      return indexByValue.get(value)
    },

    valueAt(index: number): T {
      return values[index]
    },

    register(value: T): number {
      const index = values.length
      indexByValue.set(value, index)
      values.push(value)

      return index
    },

    values(): IterableIterator<T> {
      return takeFirst(values, values.length)
    },
  }
}
