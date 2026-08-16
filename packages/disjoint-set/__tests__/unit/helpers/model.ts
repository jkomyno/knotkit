/**
 * Naive reference implementation of the disjoint set contract, used as an
 * oracle for the property tests.
 *
 * Every element carries an explicit component label and `unite` relabels one
 * whole component to the other. That costs O(n) per union, which is exactly the
 * cost union-find exists to avoid, but it is obviously correct by inspection,
 * which is the only property an oracle needs.
 */
export interface ReferenceDisjointSet<T> {
  /** Number of elements across all sets. */
  readonly size: number
  /** Number of disjoint sets. */
  readonly setCount: number
  /** Registered elements, in insertion order. */
  readonly elements: readonly T[]
  /** Return `true` when the element belongs to the disjoint set. */
  has(element: T): boolean
  /**
   * Add an element as its own singleton set.
   *
   * @throws {Error} When the element is already present.
   */
  add(element: T): void
  /**
   * Merge the components of `x` and `y`.
   *
   * @returns `true` when two distinct components were merged.
   * @throws {Error} When either element is absent.
   */
  unite(x: T, y: T): boolean
  /**
   * Return `true` when `x` and `y` share a component.
   *
   * @throws {Error} When either element is absent.
   */
  areConnected(x: T, y: T): boolean
  /** Groups of connected elements, each group in insertion order. */
  partition(): T[][]
}

/** Create a {@link ReferenceDisjointSet}, optionally pre-populated. */
export function referenceDisjointSet<T>(elements?: Iterable<T>): ReferenceDisjointSet<T> {
  const componentByElement = new Map<T, number>()
  const insertionOrder: T[] = []
  let nextComponent = 0

  const componentOf = (element: T): number => {
    const component = componentByElement.get(element)

    if (component === undefined) {
      throw new Error('Element is not part of the disjoint set')
    }

    return component
  }

  const add = (element: T): void => {
    if (componentByElement.has(element)) {
      throw new Error('Element is already part of the disjoint set')
    }

    componentByElement.set(element, nextComponent)
    insertionOrder.push(element)
    nextComponent += 1
  }

  if (elements !== undefined) {
    for (const element of elements) {
      add(element)
    }
  }

  return {
    get size(): number {
      return insertionOrder.length
    },

    get setCount(): number {
      return new Set(componentByElement.values()).size
    },

    get elements(): readonly T[] {
      return insertionOrder
    },

    has(element: T): boolean {
      return componentByElement.has(element)
    },

    add,

    unite(x: T, y: T): boolean {
      const target = componentOf(x)
      const source = componentOf(y)

      if (target === source) {
        return false
      }

      for (const [element, component] of componentByElement) {
        if (component === source) {
          componentByElement.set(element, target)
        }
      }

      return true
    },

    areConnected(x: T, y: T): boolean {
      return componentOf(x) === componentOf(y)
    },

    partition(): T[][] {
      const groups = new Map<number, T[]>()

      for (const [element, component] of componentByElement) {
        const group = groups.get(component)

        if (group === undefined) {
          groups.set(component, [element])
        } else {
          group.push(element)
        }
      }

      return [...groups.values()]
    },
  }
}

/**
 * Reduce a partition to a canonical string, so that two partitions of the same
 * elements compare equal regardless of which member represents each group and
 * in which order the groups were produced.
 *
 * Elements are keyed by their JSON form, which distinguishes every element type
 * the suites generate. It does not separate `NaN` from `null`, or `-0` from `0`,
 * and no property here partitions those.
 */
export function canonicalPartition<T>(groups: Iterable<readonly T[]>): string {
  return JSON.stringify(
    Array.from(groups, (group) => group.map((member) => JSON.stringify(member)).toSorted()).toSorted(),
  )
}

/** Return `true` when two partitions of the same elements contain the same groups. */
export function samePartition<T>(left: Iterable<readonly T[]>, right: Iterable<readonly T[]>): boolean {
  return canonicalPartition(left) === canonicalPartition(right)
}
