import type { FrequencyTable, FrequencyTableKind } from '../frequency-table'
import { assertCapacity, assertIndex, assertRange, assertUpdate } from './validation'

export interface FrequencyStorage {
  readonly count: (key: number) => number
  readonly add: (key: number, delta: number) => void
  readonly rangeSum: (start: number, end: number) => number
  readonly at: (rank: number) => number
  readonly clear: () => void
}

export function constructFrequencyTable(
  kind: FrequencyTableKind,
  capacity: number,
  allocate: (capacity: number) => FrequencyStorage,
): FrequencyTable {
  assertCapacity(capacity)
  const storage = allocate(capacity)

  let size = 0

  return {
    kind,
    capacity,
    get size() {
      return size
    },
    count(key) {
      assertIndex(key, 0, capacity)
      return storage.count(key)
    },
    add(key, delta = 1) {
      assertIndex(key, 0, capacity)
      assertUpdate(delta, () => storage.count(key), size)
      storage.add(key, delta)
      size += delta
    },
    prefixSum(end) {
      assertRange(0, end, capacity)
      return storage.rangeSum(0, end)
    },
    rangeSum(start, end) {
      assertRange(start, end, capacity)
      return storage.rangeSum(start, end)
    },
    at(position) {
      assertIndex(position, -size, size)
      return storage.at(position < 0 ? position + size : position)
    },
    clear() {
      storage.clear()
      size = 0
    },
  }
}
