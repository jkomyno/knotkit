import type { FrequencyTable } from './frequency-table'
import { constructFrequencyTable, type FrequencyStorage } from './internal/construct'

function fenwickStorage(capacity: number): FrequencyStorage {
  const counts = new Uint32Array(capacity + 1)
  const topBit = 2 ** Math.floor(Math.log2(capacity))

  function prefix(end: number): number {
    let sum = 0

    for (let i = end; i > 0; i &= i - 1) {
      sum += counts[i]
    }

    return sum
  }

  return {
    count(key) {
      const end = key + 1
      const start = end & (end - 1)

      let count = counts[end]

      for (let i = key; i > start; i &= i - 1) {
        count -= counts[i]
      }

      return count
    },
    add(key, delta) {
      for (let i = key + 1; i <= capacity; i += i & -i) {
        counts[i] += delta
      }
    },
    rangeSum(start, end) {
      return prefix(end) - prefix(start)
    },
    at(rank) {
      let key = 0

      for (let step = topBit; step > 0; step >>>= 1) {
        const next = key + step

        if (next <= capacity && counts[next] <= rank) {
          rank -= counts[next]
          key = next
        }
      }

      return key
    },
    clear() {
      counts.fill(0)
    },
  }
}

/** Create an empty binary indexed tree. Count, add, sum and selection take O(log(capacity + 1)).
 * Construction and clearing take O(capacity + 1) and counters occupy 4(capacity + 1) bytes.
 * @throws {FrequencyTableInvalidInputError} INVALID_CAPACITY unless capacity is an integer in [0, 2^31 - 1].
 */
export function fenwickFrequencyTable(capacity: number): FrequencyTable {
  return constructFrequencyTable('fenwick', capacity, fenwickStorage)
}
