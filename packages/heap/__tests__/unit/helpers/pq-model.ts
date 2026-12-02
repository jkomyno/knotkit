import type { Order } from '../../../src'

export interface ReferenceEntry<K, V> {
  readonly key: K
  readonly value: V
}

export interface ReferencePriorityQueue<K, V> {
  readonly size: number
  has(value: V): boolean
  peekEntry(): ReferenceEntry<K, V>
  removeExact(value: V): ReferenceEntry<K, V>
  delete(value: V): boolean
  push(key: K, value: V): void
  updateKey(key: K, value: V): void
  keyOf(value: V): K
  drain(): ReferenceEntry<K, V>[]
}

export function referencePriorityQueue<K, V>(order: Order<K>): ReferencePriorityQueue<K, V> {
  const entryByValue = new Map<V, K>()
  const sortedEntries = (): ReferenceEntry<K, V>[] =>
    [...entryByValue].map(([value, key]) => ({ key, value })).toSorted((self, that) => order(self.key, that.key))
  const residentEntryOf = (value: V): ReferenceEntry<K, V> => {
    const key = entryByValue.get(value)

    if (key === undefined) {
      throw new Error('Reference priority queue does not hold the value')
    }

    return { key, value }
  }

  return {
    get size(): number {
      return entryByValue.size
    },

    has(value: V): boolean {
      return entryByValue.has(value)
    },

    peekEntry(): ReferenceEntry<K, V> {
      const sorted = sortedEntries()

      if (sorted.length === 0) {
        throw new Error('Reference priority queue is empty')
      }

      return sorted[0]
    },

    removeExact(value: V): ReferenceEntry<K, V> {
      const entry = residentEntryOf(value)

      entryByValue.delete(value)

      return entry
    },

    delete(value: V): boolean {
      return entryByValue.delete(value)
    },

    push(key: K, value: V): void {
      if (entryByValue.has(value)) {
        throw new Error('Reference priority queue already holds the value')
      }

      entryByValue.set(value, key)
    },

    updateKey(key: K, value: V): void {
      residentEntryOf(value)
      entryByValue.set(value, key)
    },

    keyOf(value: V): K {
      return residentEntryOf(value).key
    },

    drain(): ReferenceEntry<K, V>[] {
      const drained = sortedEntries()

      entryByValue.clear()

      return drained
    },
  }
}

const canonicalPairs = <K, V>(pairs: readonly (readonly [K, V])[]): string =>
  JSON.stringify(pairs.map(([key, value]) => JSON.stringify([key, value])).toSorted())

export function samePairMultiset<K, V>(
  left: readonly (readonly [K, V])[],
  right: readonly (readonly [K, V])[],
): boolean {
  return canonicalPairs(left) === canonicalPairs(right)
}
