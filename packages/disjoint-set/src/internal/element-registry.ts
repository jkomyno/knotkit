import { DisjointSetInvalidInputError } from '../errors'

/**
 * Two-way mapping between elements and the dense integer indices that the
 * disjoint set implementations store internally.
 *
 * Indices are assigned in insertion order and never reused, so an element keeps
 * the same index for the lifetime of the registry.
 *
 * Elements are read back from the insertion-order array rather than from the
 * `Map`, so a `-0` element is reported exactly as it was passed in. A `Map` key
 * would have been normalized to `+0`.
 */
export interface ElementRegistry<T> {
  /** Number of registered elements. O(1). */
  readonly size: number
  /** Return `true` when the element is registered. O(1) average. */
  has(element: T): boolean
  /**
   * Return the index assigned to the element. O(1) average.
   *
   * @throws {DisjointSetInvalidInputError} When the element is not registered.
   */
  indexOf(element: T): number
  /** Return the element assigned to the index. O(1). */
  elementAt(index: number): T
  /**
   * Assign the next free index to the element and return it. O(1) amortized.
   *
   * @throws {DisjointSetInvalidInputError} When the element is already registered.
   */
  register(element: T): number
  /**
   * Iterate over the elements registered at the moment of the call, in
   * insertion order. O(1) per step. Elements registered later are not visited,
   * so registering during iteration terminates.
   */
  elements(): IterableIterator<T>
}

/**
 * Yield the first `count` entries of an array that only ever grows. Taking
 * `count` as an argument freezes the bound when the generator is created rather
 * than when it is first advanced.
 */
function* takeFirst<T>(source: readonly T[], count: number): IterableIterator<T> {
  for (let index = 0; index < count; index += 1) {
    yield source[index]
  }
}

/** Create an empty {@link ElementRegistry}. */
export function createElementRegistry<T>(): ElementRegistry<T> {
  const indexByElement = new Map<T, number>()
  const elements: T[] = []

  return {
    get size(): number {
      return elements.length
    },

    has(element: T): boolean {
      return indexByElement.has(element)
    },

    indexOf(element: T): number {
      const index = indexByElement.get(element)

      if (index === undefined) {
        throw new DisjointSetInvalidInputError('ELEMENT_NOT_FOUND', 'Element is not part of the disjoint set')
      }

      return index
    },

    elementAt(index: number): T {
      return elements[index]
    },

    register(element: T): number {
      if (indexByElement.has(element)) {
        throw new DisjointSetInvalidInputError(
          'ELEMENT_ALREADY_REGISTERED',
          'Element is already part of the disjoint set',
        )
      }

      const index = elements.length
      indexByElement.set(element, index)
      elements.push(element)

      return index
    },

    elements(): IterableIterator<T> {
      return takeFirst(elements, elements.length)
    },
  }
}

/**
 * Group every registered element under the element that represents its set.
 * O(n * alpha(n)) time and O(n) space.
 *
 * `findIndex` resolves an element index to the index of its representative, so
 * this helper works for any storage layout.
 */
export function groupByRepresentative<T>(
  registry: ElementRegistry<T>,
  findIndex: (index: number) => number,
): Map<T, T[]> {
  const sets = new Map<T, T[]>()
  const size = registry.size

  for (let index = 0; index < size; index += 1) {
    const element = registry.elementAt(index)
    const representative = registry.elementAt(findIndex(index))
    const group = sets.get(representative)

    if (group === undefined) {
      sets.set(representative, [element])
    } else {
      group.push(element)
    }
  }

  return sets
}
