import type { Order } from '../../../src'

export interface ReferenceHeap<T> {
  readonly size: number
  peek(): T
  pop(): T
  push(value: T): void
  drain(): T[]
}

export function referenceHeap<T>(order: Order<T>): ReferenceHeap<T> {
  const values: T[] = []

  const sortedCopy = (): T[] => [...values].toSorted((self, that) => order(self, that))

  const pop = (): T => {
    const sorted = sortedCopy()

    if (sorted.length === 0) {
      throw new Error('Reference heap is empty')
    }

    const extreme = sorted[0]

    values.splice(values.indexOf(extreme), 1)

    return extreme
  }

  return {
    get size(): number {
      return values.length
    },

    peek(): T {
      const sorted = sortedCopy()

      if (sorted.length === 0) {
        throw new Error('Reference heap is empty')
      }

      return sorted[0]
    },

    pop,

    push(value: T): void {
      values.push(value)
    },

    drain(): T[] {
      const drained = sortedCopy()
      values.length = 0

      return drained
    },
  }
}

export function sameMultiset(left: readonly number[], right: readonly number[], order: Order<number>): boolean {
  const canonical = (values: readonly number[]): string =>
    JSON.stringify([...values].toSorted((self, that) => order(self, that)))

  return canonical(left) === canonical(right)
}
