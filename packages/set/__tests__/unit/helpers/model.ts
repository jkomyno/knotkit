/**
 * Reference model for the property tests, backed by a plain `Set<T>`.
 *
 * `Set` already gives `add`/`has`/`size` with the exact SameValueZero equality
 * and no-op-on-duplicate behavior `snapshotSet` documents, which is enough to
 * make it an oracle for current-state membership: obviously correct by
 * inspection, which is the only property an oracle needs.
 *
 * `Set` does not preserve first-registration order on re-insertion (KTD-4), so
 * this model additionally tracks insertion order itself for iteration-order
 * checks; a value keeps its original position even after being removed and
 * re-added.
 *
 * U3 extends this model with a full copy per `snapshot()` call, once
 * `snapshotSet` grows a snapshot API.
 */
export interface ReferenceSnapshotSet<T> {
  /** Number of values currently present. */
  readonly size: number
  /** Return `true` when the value is currently present. */
  has(value: T): boolean
  /**
   * Insert a value.
   *
   * @returns `true` when the value was not already present.
   */
  add(value: T): boolean
  /**
   * Delete a value.
   *
   * @returns `true` when the value was present and is now removed.
   */
  remove(value: T): boolean
  /** Values present, in first-registration order. */
  values(): T[]
}

/** Create a {@link ReferenceSnapshotSet}, optionally pre-populated. */
export function referenceSnapshotSet<T>(values?: Iterable<T>): ReferenceSnapshotSet<T> {
  const present = new Set<T>()
  const registrationOrder: T[] = []
  const registered = new Set<T>()

  const add = (value: T): boolean => {
    if (!registered.has(value)) {
      registered.add(value)
      registrationOrder.push(value)
    }

    if (present.has(value)) {
      return false
    }

    present.add(value)

    return true
  }

  const remove = (value: T): boolean => {
    return present.delete(value)
  }

  if (values !== undefined) {
    for (const value of values) {
      add(value)
    }
  }

  return {
    get size(): number {
      return present.size
    },

    has(value: T): boolean {
      return present.has(value)
    },

    add,
    remove,

    values(): T[] {
      return registrationOrder.filter((value) => present.has(value))
    },
  }
}
