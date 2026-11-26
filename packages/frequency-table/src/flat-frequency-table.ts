import type { FrequencyTable } from './frequency-table'
import { constructFrequencyTable, type FrequencyStorage } from './internal/construct'

function flatStorage(capacity: number): FrequencyStorage {
  const counts = new Uint32Array(capacity)

  return {
    count(key) {
      return counts[key]
    },
    add(key, delta) {
      counts[key] += delta
    },
    rangeSum(start, end) {
      let sum = 0

      for (let key = start; key < end; key++) {
        sum += counts[key]
      }

      return sum
    },
    at(rank) {
      let key = 0

      while (counts[key] <= rank) {
        rank -= counts[key]
        key++
      }

      return key
    },
    clear() {
      counts.fill(0)
    },
  }
}

/** Create an empty flat histogram using four bytes per key. Count and add take O(1).
 * Sums scan the requested range. Selection, initialization, and clearing take O(capacity) in the worst case.
 * @throws {FrequencyTableInvalidInputError} INVALID_CAPACITY unless capacity is an integer in [0, 2^31 - 1].
 */
export function flatFrequencyTable(capacity: number): FrequencyTable {
  return constructFrequencyTable('flat', capacity, flatStorage)
}
