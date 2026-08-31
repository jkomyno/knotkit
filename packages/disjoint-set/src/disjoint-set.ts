/*
 * Storage layout, drawn for two sets over five elements, {a, b, c} and {d, e},
 * where the letters are the elements and the numbers are the indices the
 * registry assigned them.
 *
 *   The forest, in which every root is its own parent:
 *
 *       0 (a)        3 (d)
 *       /   \            \
 *    1 (b)  2 (c)        4 (e)
 *
 *   One heap object per element, reached through a pointer held in `nodes`:
 *
 *     nodes[0] -> { parent: 0, rank: 1 }
 *     nodes[1] -> { parent: 0, rank: 0 }
 *     nodes[2] -> { parent: 0, rank: 0 }
 *     nodes[3] -> { parent: 3, rank: 1 }
 *     nodes[4] -> { parent: 3, rank: 0 }
 *
 * Reading a parent follows that pointer, so walking up a tree hops around the
 * heap. See `struct-of-arrays-disjoint-set.ts` for the same forest in two typed arrays.
 */

import { createElementRegistry, groupByRepresentative } from './internal/element-registry'

/**
 * A collection of elements partitioned into disjoint sets, also known as
 * union-find.
 *
 * Every element belongs to exactly one set, and each set is identified by one
 * of its members, its representative. Two elements are connected when they
 * resolve to the same representative. Which member acts as the representative
 * is an implementation detail. It can change after any `unite` call, so treat
 * it as a comparable token rather than a stable identity.
 *
 * Elements are compared with `SameValueZero`, the same equality that `Map` and
 * `Set` use. `NaN` equals itself, and `0` equals `-0`.
 *
 * All implementations mutate in place. Complexities below are stated for `n`
 * elements. `alpha` is the inverse Ackermann function, which stays below 5 for
 * every practical input size, so the amortized bounds are constant in practice.
 *
 * The type parameter is invariant: a mutable container both consumes and
 * produces `T`. Every callable member is declared in property syntax so
 * `strictFunctionTypes` keeps the parameters that mention `T` contravariant;
 * method-syntax parameters would compare bivariantly and let `DisjointSet<Dog>`
 * widen into `DisjointSet<Animal>`, defeating the invariance `in out T` exists
 * to enforce. The members whose parameters mention `T` in neither position
 * follow the same syntax so the interface reads uniformly.
 */
export interface DisjointSet<in out T> {
  /** Stable identifier for the implementation's storage layout. */
  readonly kind: DisjointSetKind
  /** Number of elements across all sets. O(1). */
  readonly size: number
  /** Number of disjoint sets. O(1). */
  readonly setCount: number
  /** Return `true` when the element belongs to the disjoint set. O(1) average. */
  readonly has: (element: T) => boolean
  /**
   * Merge the sets containing `x` and `y`. O(alpha(n)) amortized.
   *
   * @returns `true` when two distinct sets were merged, `false` when both
   * elements already belonged to the same set.
   * @throws {DisjointSetInvalidInputError} When either element is absent.
   */
  readonly unite: (x: T, y: T) => boolean
  /**
   * Return `true` when `x` and `y` belong to the same set. O(alpha(n))
   * amortized.
   *
   * @throws {DisjointSetInvalidInputError} When either element is absent.
   */
  readonly areConnected: (x: T, y: T) => boolean
  /**
   * Return the representative of the set containing the element. O(alpha(n))
   * amortized.
   *
   * @throws {DisjointSetInvalidInputError} When the element is absent.
   */
  readonly find: (element: T) => T
  /**
   * Iterate over every element in insertion order. O(1) per step, O(n) total.
   *
   * The iterator covers the elements present when the call was made, so adding
   * elements while iterating does not extend the walk.
   */
  readonly elements: () => IterableIterator<T>
  /**
   * Collect every set into a `Map` keyed by representative. Members appear in
   * insertion order. O(n * alpha(n)) time and O(n) space. The result is a copy
   * and does not track later mutations.
   */
  readonly sets: () => Map<T, T[]>
}

/** A disjoint set whose element domain can grow after construction. */
export interface GrowableDisjointSet<in out T> extends DisjointSet<T> {
  /** Generic growable layouts use object or struct-of-arrays storage. */
  readonly kind: GrowableDisjointSetKind
  /**
   * Add an element as its own singleton set. O(1) amortized.
   *
   * @throws {DisjointSetInvalidInputError} With code
   * `ELEMENT_ALREADY_REGISTERED` when the element is already present.
   */
  readonly add: (element: T) => void
}

/**
 * Every storage layout this package provides, as a runtime value.
 *
 * Exported so a caller can enumerate the layouts exhaustively without
 * restating them, and so {@link DisjointSetKind} is derived from the list
 * rather than duplicating it. `GROWABLE_DISJOINT_SET_LAYOUTS` in `layouts.ts`
 * is the matching construction table.
 */
export const DISJOINT_SET_KINDS = ['indexed', 'object', 'struct-of-arrays'] as const

/** Storage layouts provided by this package. */
export type DisjointSetKind = (typeof DISJOINT_SET_KINDS)[number]

/**
 * Narrow an untrusted value to a {@link DisjointSetKind}, against
 * {@link DISJOINT_SET_KINDS} rather than a second copy of the list. Internal
 * to this package: deserialization is the only caller.
 */
export function isDisjointSetKind(value: unknown): value is DisjointSetKind {
  return DISJOINT_SET_KINDS.some((kind) => kind === value)
}

/**
 * The layouts whose element domain can grow after construction, and which
 * therefore share the {@link GrowableDisjointSetFactory} construction
 * contract.
 *
 * `indexed` is excluded because it is built from an element count rather than
 * an iterable of elements: it discriminates on a different axis than the two
 * generic layouts, so folding it into one table would require a factory type
 * that fits neither call site.
 */
export const GROWABLE_DISJOINT_SET_KINDS = ['object', 'struct-of-arrays'] as const

/** Storage layouts that accept new elements after construction. */
export type GrowableDisjointSetKind = (typeof GROWABLE_DISJOINT_SET_KINDS)[number]

/**
 * Create a {@link DisjointSet} from an optional iterable of elements, each
 * starting in its own singleton set.
 */
export type GrowableDisjointSetFactory = <T>(elements?: Iterable<T>) => GrowableDisjointSet<T>

/** Parent pointer and rank of a single node, stored as one object per element. */
interface Node {
  parent: number
  rank: number
}

/**
 * Create a {@link DisjointSet} backed by one `{ parent, rank }` object per
 * element, optionally pre-populated with elements that each start in their own
 * singleton set.
 *
 * Merges follow union by rank. The shorter tree is attached under the taller
 * one, so tree height grows only when two trees of equal rank meet. Lookups
 * follow path halving, a single-pass compression that repoints every node it
 * visits to its grandparent and then continues from that grandparent. Together
 * they bound each operation at O(alpha(n)) amortized time.
 *
 * Prefer {@link indexedDisjointSet} when elements are the dense integer range
 * `0..size - 1`, or {@link structOfArraysDisjointSet} for large generic element counts.
 *
 * @param elements - Elements to insert, each in its own singleton set.
 * @throws {DisjointSetInvalidInputError} When `elements` yields the same element twice.
 */
export function objectDisjointSet<T>(elements?: Iterable<T>): GrowableDisjointSet<T> {
  const registry = createElementRegistry<T>()
  const nodes: Node[] = []
  let setCount = 0

  function addNode(element: T): void {
    const index = registry.register(element)
    nodes.push({ parent: index, rank: 0 })
    setCount += 1
  }

  /**
   * Resolve an index to the index of its representative, halving the path it
   * walks along the way.
   */
  function findIndex(index: number): number {
    let node = nodes[index]
    let parent = node.parent

    while (index !== parent) {
      const grandparent = nodes[parent].parent
      node.parent = grandparent
      index = grandparent
      node = nodes[index]
      parent = node.parent
    }

    return index
  }

  if (elements !== undefined) {
    for (const element of elements) {
      addNode(element)
    }
  }

  return {
    kind: 'object',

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

      const nodeX = nodes[rootX]
      const nodeY = nodes[rootY]
      const rankX = nodeX.rank
      const rankY = nodeY.rank

      // Union by rank: the shorter tree hangs under the taller one.
      if (rankX < rankY) {
        nodeX.parent = rootY
      } else {
        nodeY.parent = rootX

        // Equal ranks are the only case where the merged tree gains a level.
        if (rankX === rankY) {
          nodeX.rank = rankX + 1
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
