import { __DEQUE_LAYOUTS } from 'knotkit/deque'
import { type InvertedIndex, invertedIndex } from 'knotkit/inverted-index'
import type { MinimizerIndexFactory, PositionDequeFactory } from './injection'
import type { MinimizerIndex } from './minimizer-index'

/** The deque every minimizer scan keeps its candidate k-mer positions in. */
export const positionDeque: PositionDequeFactory = __DEQUE_LAYOUTS['float64-array']

/** The pending representatives a rebuild waits for before the first packed index exists. */
const FIRST_REBUILD = 64

/**
 * Serve a growing index from `knotkit/inverted-index`, which is built once: new representatives wait in a map of
 * arrays until they match the number of packed ones, then the whole index is rebuilt from every representative's keys.
 *
 * Doubling gives O(log r) rebuilds for r representatives. The record scans sum to O(r), and each of the t supplied
 * keys may be revisited in O(log r) rebuilds. `forEachPosting` reads the packed list through its iterator, then the
 * pending list. The mutable tail borrows an idea from ZBSearch's frozen segments.
 */
export const rebuiltInvertedIndexMinimizerIndex: MinimizerIndexFactory = (): MinimizerIndex => {
  const representativeKeys: (readonly number[])[] = []
  const pending = new Map<number, number[]>()

  let packed: InvertedIndex<number> | undefined
  let packedCount = 0
  let postingCount = 0

  return Object.freeze({
    kind: 'rebuilt-inverted-index',
    get size() {
      let pendingOnly = 0

      for (const key of pending.keys()) {
        if (packed === undefined || packed.postings(key).next().done === true) {
          pendingOnly += 1
        }
      }

      return (packed?.size ?? 0) + pendingOnly
    },
    get postingCount() {
      return postingCount
    },
    add: (keys: readonly number[]) => {
      const id = representativeKeys.length

      representativeKeys.push(keys.slice())

      for (const key of keys) {
        const representatives = pending.get(key)

        if (representatives === undefined) {
          pending.set(key, [id])
          postingCount += 1
        } else if (representatives[representatives.length - 1] !== id) {
          representatives.push(id)
          postingCount += 1
        }
      }

      if (representativeKeys.length - packedCount >= Math.max(FIRST_REBUILD, packedCount)) {
        packed = invertedIndex(representativeKeys, (recordKeys) => recordKeys)
        packedCount = representativeKeys.length
        pending.clear()
      }

      return id
    },
    forEachPosting: (key: number, visit: (representative: number) => void) => {
      if (packed !== undefined) {
        for (const representative of packed.postings(key)) {
          visit(representative)
        }
      }

      const representatives = pending.get(key)

      if (representatives !== undefined) {
        for (let i = 0; i < representatives.length; i += 1) {
          visit(representatives[i])
        }
      }
    },
  } as const)
}
