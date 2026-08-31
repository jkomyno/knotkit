/**
 * Reference model for the property tests, backed by a plain `Set<T>`.
 *
 * `Set` already gives `add`/`has`/`size` with the exact SameValueZero equality
 * and no-op-on-duplicate behavior `snapshotSet` documents, which is enough to
 * make it an oracle for current-state membership: obviously correct by
 * inspection, which is the only property an oracle needs.
 *
 * `Set` does not preserve first-registration order on re-insertion, so
 * this model additionally tracks insertion order itself for iteration-order
 * checks; a value keeps its original position even after being removed and
 * re-added.
 *
 * `createSnapshot()` records a full copy of `present` plus the registration order
 * frozen at that moment, keyed by the model's own independent id counter.
 * Properties call `set.createSnapshot()` and `model.createSnapshot()` in lockstep and
 * compare the two ids' *answers*, not the id values themselves, so the model
 * does not need to mint the same numbers `snapshotSet` does.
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
  delete(value: T): boolean
  /** Values present, in first-registration order. */
  values(): T[]
  /**
   * Record a full copy of the current state, keyed by a model-local id.
   *
   * @returns the model-local id recorded for this call.
   */
  createSnapshot(): number
  /**
   * Return `true` when the value was present at the recorded snapshot.
   *
   * @throws {Error} When `id` was never returned by `createSnapshot()`.
   */
  hasAt(id: number, value: T): boolean
  /** Values present at the recorded snapshot, in first-registration order.
   *
   * @throws {Error} When `id` was never returned by `createSnapshot()`.
   */
  valuesAt(id: number): T[]
}

/** Create a {@link ReferenceSnapshotSet}, optionally pre-populated. */
export function referenceSnapshotSet<T>(values?: Iterable<T>): ReferenceSnapshotSet<T> {
  const present = new Set<T>()
  const registrationOrder: T[] = []
  const registered = new Set<T>()
  const snapshots = new Map<number, { present: Set<T>; registrationOrder: T[] }>()
  let nextSnapshotId = 0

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

  const deleteValue = (value: T): boolean => {
    return present.delete(value)
  }

  const getSnapshot = (id: number): { present: Set<T>; registrationOrder: T[] } => {
    const snapshot = snapshots.get(id)

    if (snapshot === undefined) {
      throw new Error(`Model snapshot id ${id} was never returned by createSnapshot()`)
    }

    return snapshot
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
    delete: deleteValue,

    values(): T[] {
      return registrationOrder.filter((value) => present.has(value))
    },

    createSnapshot(): number {
      const id = nextSnapshotId
      nextSnapshotId += 1
      snapshots.set(id, { present: new Set(present), registrationOrder: [...registrationOrder] })

      return id
    },

    hasAt(id: number, value: T): boolean {
      return getSnapshot(id).present.has(value)
    },

    valuesAt(id: number): T[] {
      const snapshot = getSnapshot(id)

      return snapshot.registrationOrder.filter((value) => snapshot.present.has(value))
    },
  }
}
