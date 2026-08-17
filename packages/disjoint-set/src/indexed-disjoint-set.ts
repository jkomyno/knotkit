import type { DisjointSet } from './disjoint-set'
import { DisjointSetInvalidInputError } from './errors'

const INITIAL_CAPACITY = 16
const MAX_SIZE = 0x7fffffff

function validateSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_SIZE) {
    throw new DisjointSetInvalidInputError(
      'SIZE_OUT_OF_RANGE',
      `Indexed disjoint-set size must be a safe integer between 0 and ${MAX_SIZE}`,
    )
  }
}

function* indices(count: number): IterableIterator<number> {
  for (let index = 0; index < count; index += 1) {
    yield index
  }
}

/**
 * Create a disjoint set over the dense integer range `0..size - 1`.
 *
 * Parent pointers and ranks are stored directly in typed arrays, with no
 * element-to-index `Map` or element array. Calling `add` appends the next dense
 * index, so `set.add(set.size)` is valid and every other new value is rejected.
 *
 * @param size - Initial number of elements.
 * @throws {DisjointSetInvalidInputError} When `size` is not a safe integer in
 * the supported `Int32Array` index range.
 */
export function indexedDisjointSet(size: number): DisjointSet<number> {
  validateSize(size)

  let parents = new Int32Array(size)
  let ranks = new Uint8Array(size)
  let elementCount = size
  let setCount = size

  for (let index = 0; index < size; index += 1) {
    parents[index] = index
  }

  function has(element: number): boolean {
    return Number.isSafeInteger(element) && element >= 0 && element < elementCount
  }

  function indexOf(element: number): number {
    if (!has(element)) {
      throw new DisjointSetInvalidInputError('ELEMENT_NOT_FOUND', 'Element is not part of the disjoint set')
    }

    return element
  }

  function grow(): void {
    const currentCapacity = parents.length
    const nextCapacity = Math.min(Math.max(INITIAL_CAPACITY, currentCapacity * 2), MAX_SIZE)

    if (nextCapacity <= currentCapacity) {
      throw new DisjointSetInvalidInputError(
        'MAX_SIZE_EXCEEDED',
        `Indexed disjoint sets cannot contain more than ${MAX_SIZE} elements`,
      )
    }

    const grownParents = new Int32Array(nextCapacity)
    grownParents.set(parents)
    parents = grownParents

    const grownRanks = new Uint8Array(nextCapacity)
    grownRanks.set(ranks)
    ranks = grownRanks
  }

  function findIndex(index: number): number {
    let parent = parents[index]

    while (index !== parent) {
      const grandparent = parents[parent]
      parents[index] = grandparent
      index = grandparent
      parent = parents[index]
    }

    return index
  }

  return {
    kind: 'indexed',

    get size(): number {
      return elementCount
    },

    get setCount(): number {
      return setCount
    },

    has,

    add(element: number): void {
      if (has(element)) {
        throw new DisjointSetInvalidInputError(
          'ELEMENT_ALREADY_REGISTERED',
          'Element is already part of the disjoint set',
        )
      }

      if (element !== elementCount) {
        throw new DisjointSetInvalidInputError(
          'NON_SEQUENTIAL_APPEND',
          `Indexed disjoint sets can only append index ${elementCount}`,
        )
      }

      if (elementCount === parents.length) {
        grow()
      }

      parents[elementCount] = elementCount
      elementCount += 1
      setCount += 1
    },

    unite(x: number, y: number): boolean {
      const rootX = findIndex(indexOf(x))
      const rootY = findIndex(indexOf(y))

      if (rootX === rootY) {
        return false
      }

      const rankX = ranks[rootX]
      const rankY = ranks[rootY]

      if (rankX < rankY) {
        parents[rootX] = rootY
      } else {
        parents[rootY] = rootX

        if (rankX === rankY) {
          ranks[rootX] = rankX + 1
        }
      }

      setCount -= 1
      return true
    },

    areConnected(x: number, y: number): boolean {
      return findIndex(indexOf(x)) === findIndex(indexOf(y))
    },

    find(element: number): number {
      return findIndex(indexOf(element))
    },

    elements(): IterableIterator<number> {
      return indices(elementCount)
    },

    getSets(): Map<number, number[]> {
      const sets = new Map<number, number[]>()

      for (let element = 0; element < elementCount; element += 1) {
        const representative = findIndex(element)
        const group = sets.get(representative)

        if (group === undefined) {
          sets.set(representative, [element])
        } else {
          group.push(element)
        }
      }

      return sets
    },
  }
}
