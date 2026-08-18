import { splitmix32 } from '@knotkit/prng'
import {
  HeapInvalidInputError,
  type Heap,
  type KHeap,
  type KHeapKind,
  type Order,
  makeOrder,
  mapInputOrder,
  maxBinaryHeap,
  maxKHeap,
  minBinaryHeap,
  minKHeap,
  numberOrder,
  stringOrder,
} from 'src'
import { getInternalState, restoreKHeap } from 'src/k-heap'

/**
 * Run `fn` and return the error it throws, so assertions on the error's shape
 * run unconditionally rather than inside a `try`/`catch` (which `expect`
 * cannot see into, and which vitest's `no-conditional-expect` rule flags).
 *
 * @throws {Error} When `fn` does not throw.
 */
function captureError(fn: () => void): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }

  throw new Error('Expected function to throw')
}

/** Assert `fn` throws a `HeapInvalidInputError` carrying exactly `code`. */
function expectInvalidInput(fn: () => void, code: string): void {
  const error = captureError(fn)

  expect(error).toBeInstanceOf(HeapInvalidInputError)
  expect((error as HeapInvalidInputError).code).toBe(code)
}

/** Drain `heap` via repeated `pop` until empty, preserving extraction order. */
function drain<A>(heap: Heap<A>): A[] {
  const drained: A[] = []

  while (!heap.isEmpty()) {
    drained.push(heap.pop())
  }

  return drained
}

/** Deterministic pseudo-random permutation of the first `n` naturals. */
function permutation(n: number, seed: number): number[] {
  const rng = splitmix32(seed)
  const values = Array.from({ length: n }, (_unused, index) => index)

  // Fisher-Yates over the seeded stream.
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = values[i]
    values[i] = values[j]
    values[j] = tmp
  }

  return values
}

/** Assert the heap invariant over every parent-child pair of the internal array. */
function assertKHeapInvariant<A>(k: number, order: Order<A>, heap: KHeap<A>): void {
  const { nodes } = getInternalState(heap)
  const isMin = heap.kind === 'k-min'

  expect(heap.arity).toBe(k)
  expect(heap.size).toBe(nodes.length)

  for (let child = 1; child < nodes.length; child += 1) {
    const parent = nodes[Math.floor((child - 1) / k)]
    const comparison = order(parent, nodes[child])

    // Min heap: every parent is at most its child; max heap: at least.
    if (isMin ? comparison > 0 : comparison < 0) {
      throw new Error(
        `Heap invariant violated at child index ${child}: parent ${String(parent)} vs child ${String(nodes[child])}`,
      )
    }
  }
}

const arities: readonly number[] = [2, 3, 4, 8, 64]

describe('kind and arity', () => {
  it('records the direction and arity the factory fixed', () => {
    const min = minKHeap(3, numberOrder)
    const max = maxKHeap(5, numberOrder)

    expect(min.kind).toBe('k-min')
    expect(min.arity).toBe(3)
    expect(max.kind).toBe('k-max')
    expect(max.arity).toBe(5)
  })
})

describe('empty heap', () => {
  it('reports size 0 and isEmpty for a fresh heap', () => {
    const heap = minKHeap(4, numberOrder)

    expect(heap.size).toBe(0)
    expect(heap.isEmpty()).toBe(true)
  })

  it('throws EMPTY from peek and pop on a fresh heap', () => {
    const min = minKHeap(4, numberOrder)
    const max = maxKHeap(4, numberOrder)

    expectInvalidInput(() => min.peek(), 'EMPTY')
    expectInvalidInput(() => min.pop(), 'EMPTY')
    expectInvalidInput(() => max.peek(), 'EMPTY')
    expectInvalidInput(() => max.pop(), 'EMPTY')
  })
})

describe('arity validation', () => {
  it.each([0, 1, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 2 ** 53])(
    'rejects arity %p with INVALID_ARITY before allocating',
    (arity) => {
      expectInvalidInput(() => minKHeap(arity, numberOrder), 'INVALID_ARITY')
      expectInvalidInput(() => maxKHeap(arity, numberOrder), 'INVALID_ARITY')
    },
  )

  it('rejects arity 1 without building a structure, even with initial items', () => {
    expectInvalidInput(() => minKHeap(1, numberOrder, [3, 1, 2]), 'INVALID_ARITY')
  })
})

/** Module-scope generator, so the lint rule about non-capturing nested functions stays quiet. */
function* generatorItems(): Generator<number> {
  yield 30
  yield 1
  yield 50
}

describe('construction and drain', () => {
  it.each(arities)('drains a k=%i min heap in ascending order', (k) => {
    const heap = minKHeap(k, numberOrder, [30, 1, 50, 20])

    expect(heap.size).toBe(4)
    expect(drain(heap)).toEqual([1, 20, 30, 50])
  })

  it.each(arities)('drains a k=%i max heap in descending order', (k) => {
    const heap = maxKHeap(k, numberOrder, [30, 1, 50, 20])

    expect(drain(heap)).toEqual([50, 30, 20, 1])
  })

  it('drains the same multiset as the binary heap on identical input', () => {
    const input = [5, 3, 8, 1, 9, 2, 7, 3, 5, 0, 4, 6]
    const expected = [...input].toSorted((a, b) => a - b)

    expect(drain(minKHeap(3, numberOrder, input))).toEqual(expected)
    expect(drain(minKHeap(4, numberOrder, input))).toEqual(expected)
    expect(drain(minBinaryHeap(numberOrder, input))).toEqual(expected)
    expect(drain(maxKHeap(4, numberOrder, input))).toEqual([...expected].toReversed())
    expect(drain(maxBinaryHeap(numberOrder, input))).toEqual([...expected].toReversed())
  })

  it('k=2 drains identically to the binary heap on seeded permutations', () => {
    for (const seed of [1, 42, 777]) {
      const input = permutation(100, seed)
      const expected = [...input].toSorted((a, b) => a - b)

      expect(drain(minKHeap(2, numberOrder, input))).toEqual(expected)
      expect(drain(minBinaryHeap(numberOrder, input))).toEqual(expected)
      expect(drain(maxKHeap(2, numberOrder, input))).toEqual([...expected].toReversed())
      expect(drain(maxBinaryHeap(numberOrder, input))).toEqual([...expected].toReversed())
    }
  })

  it('handles duplicates with the multiset preserved', () => {
    const heap = minKHeap(3, numberOrder, [5, 1, 5, 1, 5])

    expect(drain(heap)).toEqual([1, 1, 5, 5, 5])
  })

  it('drains a larger multi-level input fully sorted', () => {
    const input = permutation(200, 7)
    const expected = [...input].toSorted((a, b) => a - b)

    expect(drain(minKHeap(3, numberOrder, input))).toEqual(expected)
  })

  it('accepts a Set and a generator', () => {
    expect(drain(minKHeap(4, numberOrder, new Set([30, 1, 50, 20])))).toEqual([1, 20, 30, 50])
    expect(drain(minKHeap(4, numberOrder, generatorItems()))).toEqual([1, 30, 50])
  })
})

describe('push and interleaved operations', () => {
  it('pushes one-by-one into a valid heap', () => {
    const heap = minKHeap(3, numberOrder)
    const input = permutation(50, 11)

    for (const value of input) {
      heap.push(value)
    }

    expect(heap.size).toBe(50)
    expect(drain(heap)).toEqual([...input].toSorted((a, b) => a - b))
  })

  it('keeps size truthful across mixed push and pop', () => {
    const heap = minKHeap(4, numberOrder)
    const mirror: number[] = []
    const values = permutation(30, 5)
    let next = 0

    for (let step = 0; step < 60; step += 1) {
      // Push while values remain and the coin says so; pop otherwise (never
      // from an empty heap).
      const shouldPush = next < values.length && (mirror.length === 0 || step % 3 !== 0)
      let popped: number | undefined
      let expected: number | undefined

      if (shouldPush) {
        heap.push(values[next])
        mirror.push(values[next])
        next += 1
      } else {
        expected = Math.min(...mirror)
        popped = heap.pop()
        mirror.splice(mirror.indexOf(expected), 1)
      }

      // Unconditional: `undefined` equals `undefined` whenever the op was a push.
      expect(popped).toBe(expected)
      expect(heap.size).toBe(mirror.length)
    }
  })

  it('peek is non-destructive', () => {
    const heap = minKHeap(3, numberOrder, [4, 2, 6])

    expect(heap.peek()).toBe(2)
    expect(heap.peek()).toBe(2)
    expect(heap.size).toBe(3)
  })
})

describe('custom orders', () => {
  it('orders strings under stringOrder', () => {
    const heap = minKHeap(4, stringOrder, ['pear', 'apple', 'fig'])

    expect(drain(heap)).toEqual(['apple', 'fig', 'pear'])
  })

  it('orders objects through a mapInputOrder projection', () => {
    interface Task {
      readonly priority: number
      readonly label: string
    }

    const byPriority = mapInputOrder(numberOrder, (task: Task) => task.priority)
    const heap = minKHeap(3, byPriority, [
      { priority: 3, label: 'c' },
      { priority: 1, label: 'a' },
      { priority: 2, label: 'b' },
    ])

    expect(drain(heap).map((task) => task.label)).toEqual(['a', 'b', 'c'])
  })
})

describe('NaN under numberOrder', () => {
  it('drains NaN last from a min k-heap', () => {
    const heap = minKHeap(4, numberOrder, [3, Number.NaN, 1])

    const drained = drain(heap)

    expect(drained[0]).toBe(1)
    expect(drained[1]).toBe(3)
    expect(Number.isNaN(drained[2])).toBe(true)
  })

  it('drains NaN first from a max k-heap', () => {
    const heap = maxKHeap(4, numberOrder, [3, Number.NaN, 1])

    const drained = drain(heap)

    expect(Number.isNaN(drained[0])).toBe(true)
    expect(drained[1]).toBe(3)
    expect(drained[2]).toBe(1)
  })
})

describe('undefined as an element', () => {
  // `undefined` is a legitimate element (KTD10); a custom order totally
  // orders it last. Exercised at k=3 so the physically last node can sit in
  // a mid-level position after heapification.
  const undefinedLast = makeOrder<number | undefined>((self, that) => {
    if (self === undefined) {
      return that === undefined ? 0 : 1
    }

    if (that === undefined) {
      return -1
    }

    return self < that ? -1 : self > that ? 1 : 0
  })

  it('pops correctly when the physically last node is undefined', () => {
    const heap = minKHeap(3, undefinedLast, [3, undefined, 1])

    expect(drain(heap)).toEqual([1, 3, undefined])
  })

  it('keeps size truthful across undefined pops', () => {
    const heap = minKHeap(3, undefinedLast, [undefined, 2, undefined, 1])

    heap.pop()

    expect(heap.size).toBe(3)

    heap.pop()

    expect(heap.size).toBe(2)
    expect(drain(heap)).toHaveLength(2)
  })
})

describe('internal state bridge', () => {
  it('exposes the node array through getInternalState', () => {
    const heap = minKHeap(3, numberOrder, [2, 1])
    const state = getInternalState(heap)

    expect(state.nodes).toHaveLength(2)
    expect(state.nodes[0]).toBe(1)
  })

  it('throws FOREIGN_STRUCTURE for objects this package did not produce', () => {
    const foreign = { kind: 'k-min', arity: 3 } as unknown as KHeap<number>

    expectInvalidInput(() => getInternalState(foreign), 'FOREIGN_STRUCTURE')
  })

  it('restoreKHeap adopts a validated layout without reheapifying', () => {
    // A left-to-right ascending array is a valid min k-heap for k >= 2
    // (every parent precedes every child), but Floyd's build would rearrange
    // it; adopting it exactly proves restore does not heapify.
    const nodes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]
    const heap = restoreKHeap('k-min', 3, numberOrder, nodes)

    expect(heap.size).toBe(10)
    expect(getInternalState(heap).nodes).toEqual(nodes)

    // The internal array is captured by reference.
    nodes.push(20)
    expect(heap.size).toBe(11)
  })
})

describe('invariant smoke loop', () => {
  it('holds the invariant after every operation in a seeded random walk', () => {
    const rng = splitmix32(99)
    const heap = minKHeap(4, numberOrder)
    const mirror: number[] = []
    let counter = 0

    for (let step = 0; step < 200; step += 1) {
      const value = Math.floor(rng() * 40)
      let popped: number | undefined
      let expected: number | undefined

      if (mirror.length === 0 || rng() < 0.6) {
        heap.push(value)
        mirror.push(value)
        counter += 1
      } else {
        expected = Math.min(...mirror)
        popped = heap.pop()
        mirror.splice(mirror.indexOf(expected), 1)
      }

      // Unconditional: `undefined` equals `undefined` whenever the op was a push.
      expect(popped).toBe(expected)

      assertKHeapInvariant(4, numberOrder, heap)
      expect(heap.size).toBe(mirror.length)
    }

    expect(counter).toBeGreaterThan(0)
    expect(drain(heap)).toEqual([...mirror].toSorted((a, b) => a - b))
  })
})

describe('type surface', () => {
  it('exposes KHeap kinds as the two k-ary discriminants', () => {
    const kinds: readonly KHeapKind[] = ['k-min', 'k-max']

    expect(kinds).toEqual(['k-min', 'k-max'])
  })
})
