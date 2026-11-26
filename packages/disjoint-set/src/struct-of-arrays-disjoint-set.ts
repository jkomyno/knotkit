/*
 * Storage layout, drawn for the same two sets as `disjoint-set.ts`, {a, b, c}
 * and {d, e}, where the letters are the elements and the numbers are the
 * indices the registry assigned them.
 *
 *   The forest, in which every root is its own parent:
 *
 *       0 (a)        3 (d)
 *       /   \            \
 *    1 (b)  2 (c)        4 (e)
 *
 *   Two buffers indexed by element, and no per-element object at all:
 *
 *     index       0    1    2    3    4
 *     parents [   0    0    0    3    3 ]   Int32Array, 4 bytes per element
 *     ranks   [   1    0    0    1    0 ]   Uint8Array, 1 byte per element
 *
 * Reading a parent is one indexed load, and walking up a tree stays inside the
 * same buffer.
 */

import type { GrowableDisjointSet } from './disjoint-set'
import { createElementRegistry, groupByRepresentative } from './internal/element-registry'

/** Number of nodes the typed arrays hold before the first growth. */
const INITIAL_CAPACITY = 16

/**
 * Create a {@link DisjointSet} backed by a struct of arrays. Parent pointers
 * live in an `Int32Array` and ranks in a `Uint8Array`, instead of one
 * `{ parent, rank }` object per element.
 *
 * The algorithm is the one {@link objectDisjointSet} uses, union by rank with path
 * halving, and the observable behavior is identical. Only the memory layout
 * differs, with two consequences at scale:
 *
 * - **Node memory.** A `{ parent, rank }` object plus its slot in the backing array
 *   measured 48 bytes per element in a prior V8 run (arm64), once the object
 *   header, the hidden-class pointer, and alignment are counted. The typed
 *   arrays cost exactly 5 bytes per element, so node storage shrinks by about
 *   9x. Both generic layouts additionally keep the same element registry. Use
 *   {@link indexedDisjointSet} to remove that registry for dense integer IDs.
 * - **Locality.** Parent pointers sit in one contiguous buffer, so the pointer
 *   chase inside `find` walks cache lines instead of scattered heap objects,
 *   and each read compiles to an indexed load rather than a property lookup.
 *
 * A `Uint8Array` is wide enough for ranks. Union by rank keeps rank bounded by
 * the height of the tree, which is at most log2(n), so 255 covers every element
 * count an `Int32Array` can index.
 *
 * The typed arrays double in capacity when they fill up, which makes `add`
 * amortized O(1) and leaves at most 2x the needed capacity allocated.
 *
 * @param elements - Elements to insert, each in its own singleton set.
 * @throws {DisjointSetInvalidInputError} When `elements` yields the same element twice.
 */
export function structOfArraysDisjointSet<T>(elements?: Iterable<T>): GrowableDisjointSet<T> {
  const registry = createElementRegistry<T>()

  // parents[i] is the index of i's parent. A root is its own parent.
  let parents = new Int32Array(INITIAL_CAPACITY)
  // ranks[i] is an upper bound on the height of the subtree rooted at i.
  let ranks = new Uint8Array(INITIAL_CAPACITY)
  let setCount = 0

  function addNode(element: T): void {
    const index = registry.register(element)

    if (index === parents.length) {
      const capacity = parents.length * 2
      const grownParents = new Int32Array(capacity)

      grownParents.set(parents)
      parents = grownParents

      const grownRanks = new Uint8Array(capacity)

      grownRanks.set(ranks)
      ranks = grownRanks
    }

    parents[index] = index
    setCount += 1
  }

  /**
   * Resolve an index to the index of its representative, halving the path it
   * walks along the way.
   */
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

  if (elements !== undefined) {
    for (const element of elements) {
      addNode(element)
    }
  }

  return {
    kind: 'struct-of-arrays',

    get size(): number {
      return registry.size
    },

    get setCount(): number {
      return setCount
    },

    has(element: T): boolean {
      return registry.has(element)
    },

    add(element: T): void {
      addNode(element)
    },

    unite(x: T, y: T): boolean {
      const rootX = findIndex(registry.indexOf(x))
      const rootY = findIndex(registry.indexOf(y))

      if (rootX === rootY) {
        return false
      }

      const rankX = ranks[rootX]
      const rankY = ranks[rootY]

      // Union by rank: the shorter tree hangs under the taller one.
      if (rankX < rankY) {
        parents[rootX] = rootY
      } else {
        parents[rootY] = rootX

        // Equal ranks are the only case where the merged tree gains a level.
        if (rankX === rankY) {
          ranks[rootX] = rankX + 1
        }
      }

      setCount -= 1

      return true
    },

    areConnected(x: T, y: T): boolean {
      return findIndex(registry.indexOf(x)) === findIndex(registry.indexOf(y))
    },

    find(element: T): T {
      return registry.elementAt(findIndex(registry.indexOf(element)))
    },

    elements(): IterableIterator<T> {
      return registry.elements()
    },

    sets(): Map<T, T[]> {
      return groupByRepresentative(registry, findIndex)
    },
  }
}
