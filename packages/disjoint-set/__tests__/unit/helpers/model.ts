export interface ReferenceDisjointSet<T> {
  readonly size: number
  readonly setCount: number
  readonly elements: readonly T[]
  has(element: T): boolean
  add(element: T): void
  unite(x: T, y: T): boolean
  areConnected(x: T, y: T): boolean
  partition(): T[][]
}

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
 * Elements are keyed by their JSON form, which distinguishes every element type
 * the suites generate. It does not separate `NaN` from `null`, or `-0` from `0`,
 * and no property here partitions those.
 */
export function canonicalPartition<T>(groups: Iterable<readonly T[]>): string {
  return JSON.stringify(
    Array.from(groups, (group) => group.map((member) => JSON.stringify(member)).toSorted()).toSorted(),
  )
}

export function samePartition<T>(left: Iterable<readonly T[]>, right: Iterable<readonly T[]>): boolean {
  return canonicalPartition(left) === canonicalPartition(right)
}
