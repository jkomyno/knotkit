export interface ReferenceSnapshotSet<T> {
  readonly size: number
  has(value: T): boolean
  add(value: T): boolean
  delete(value: T): boolean
  values(): T[]
  createSnapshot(): number
  hasAt(id: number, value: T): boolean
  valuesAt(id: number): T[]
}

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
