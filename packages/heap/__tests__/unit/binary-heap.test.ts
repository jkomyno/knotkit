import { splitmix32 } from '@knotkit/prng'
import {
  HeapInvalidInputError,
  type BinaryHeap,
  type BinaryHeapKind,
  type Order,
  makeOrder,
  mapInputOrder,
  maxBinaryHeap,
  minBinaryHeap,
  numberOrder,
  stringOrder,
} from 'src'
import { getInternalState, restoreBinaryHeap } from 'src/binary-heap'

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

const kinds: readonly BinaryHeapKind[] = ['binary-min', 'binary-max']

function* generatorItems(): Generator<number> {
  yield 30
  yield 1
  yield 50
  yield 20
}

describe('kind', () => {
  it('records the direction the factory fixed', () => {
    expect(minBinaryHeap(numberOrder).kind).toBe('binary-min')
    expect(maxBinaryHeap(numberOrder).kind).toBe('binary-max')
  })
})

describe('empty heap', () => {
  it.each(kinds)('reports size 0 and isEmpty for a fresh %s heap', () => {
    const heap = minBinaryHeap(numberOrder)

    expect(heap.size).toBe(0)
    expect(heap.isEmpty()).toBe(true)
  })

  it.each(kinds)('throws EMPTY from peek and pop on a fresh %s heap', () => {
    const min = minBinaryHeap(numberOrder)
    const max = maxBinaryHeap(numberOrder)

    expectInvalidInput(() => min.peek(), 'EMPTY')
    expectInvalidInput(() => min.pop(), 'EMPTY')
    expectInvalidInput(() => max.peek(), 'EMPTY')
    expectInvalidInput(() => max.pop(), 'EMPTY')
  })
})

describe('construction from an iterable', () => {
  it('drains a min heap in ascending order (AE1)', () => {
    const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

    expect(heap.size).toBe(4)
    expect(heap.isEmpty()).toBe(false)

    const drained = [heap.pop(), heap.pop(), heap.pop(), heap.pop()]

    expect(drained).toEqual([1, 20, 30, 50])

    expectInvalidInput(() => heap.peek(), 'EMPTY')
    expectInvalidInput(() => heap.pop(), 'EMPTY')
  })

  it('drains a max heap in descending order', () => {
    const heap = maxBinaryHeap(numberOrder, [30, 1, 50, 20])

    expect([heap.pop(), heap.pop(), heap.pop(), heap.pop()]).toEqual([50, 30, 20, 1])
  })

  it('copies the input iterable, so later mutation of the source is invisible', () => {
    const source = [3, 1, 2]
    const heap = minBinaryHeap(numberOrder, source)

    source.push(0)

    expect(heap.size).toBe(3)
    expect(heap.pop()).toBe(1)
  })

  it('accepts a Set', () => {
    const heap = minBinaryHeap(numberOrder, new Set([30, 1, 50, 20]))

    expect([heap.pop(), heap.pop(), heap.pop(), heap.pop()]).toEqual([1, 20, 30, 50])
  })

  it('accepts a generator', () => {
    const heap = minBinaryHeap(numberOrder, generatorItems())

    expect([heap.pop(), heap.pop(), heap.pop(), heap.pop()]).toEqual([1, 20, 30, 50])
  })

  it('handles a single element and an empty iterable', () => {
    const single = minBinaryHeap(numberOrder, [7])

    expect(single.size).toBe(1)
    expect(single.pop()).toBe(7)

    const empty = minBinaryHeap(numberOrder, [])

    expect(empty.size).toBe(0)
    expect(empty.isEmpty()).toBe(true)
  })

  it('builds valid heaps from already-sorted, reverse-sorted, and equal inputs', () => {
    for (const input of [
      [1, 2, 3, 4, 5],
      [5, 4, 3, 2, 1],
      [3, 3, 3],
      [2, 1],
    ]) {
      const heap = minBinaryHeap(numberOrder, input)

      expect(heap.size).toBe(input.length)
      expect(drain(heap)).toEqual([...input].toSorted((a, b) => a - b))
    }
  })
})

describe('push', () => {
  it('restores the invariant one element at a time', () => {
    const heap = minBinaryHeap(numberOrder)

    for (const value of [4, 2, 7, 1, 9]) {
      heap.push(value)
    }

    expect(heap.size).toBe(5)
    expect(drain(heap)).toEqual([1, 2, 4, 7, 9])
  })

  it('works on a max heap', () => {
    const heap = maxBinaryHeap(numberOrder)

    for (const value of [4, 2, 7, 1, 9]) {
      heap.push(value)
    }

    expect(drain(heap)).toEqual([9, 7, 4, 2, 1])
  })
})

describe('duplicates', () => {
  it('drains repeated elements with the multiset preserved', () => {
    const heap = minBinaryHeap(numberOrder, [5, 1, 5, 1])

    expect(drain(heap)).toEqual([1, 1, 5, 5])
  })

  it('preserves the multiset across interleaved pushes and pops', () => {
    const heap = minBinaryHeap(numberOrder)

    heap.push(2)
    heap.push(2)
    expect(heap.pop()).toBe(2)
    heap.push(2)
    heap.push(3)

    expect(heap.size).toBe(3)
    expect(drain(heap)).toEqual([2, 2, 3])
  })
})

describe('peek', () => {
  it('returns the extreme element without removing it', () => {
    const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

    expect(heap.peek()).toBe(1)
    expect(heap.peek()).toBe(1)
    expect(heap.size).toBe(4)

    expect(heap.pop()).toBe(1)
    expect(heap.peek()).toBe(20)
  })

  it('tracks the extreme through mixed operations', () => {
    const heap = maxBinaryHeap(numberOrder)

    heap.push(5)
    heap.push(9)
    expect(heap.peek()).toBe(9)

    heap.push(12)
    expect(heap.peek()).toBe(12)

    expect(heap.pop()).toBe(12)
    expect(heap.peek()).toBe(9)

    heap.push(1)
    expect(heap.peek()).toBe(9)
    expect(heap.size).toBe(3)
  })
})

describe('custom orders', () => {
  it('orders strings lexicographically', () => {
    const heap = minBinaryHeap(stringOrder, ['pear', 'apple', 'fig'])

    expect(drain(heap)).toEqual(['apple', 'fig', 'pear'])
  })

  it('orders objects through a mapInputOrder projection', () => {
    interface Task {
      readonly priority: number
      readonly label: string
    }

    const byPriority: Order<Task> = mapInputOrder(numberOrder, (task) => task.priority)
    const heap = minBinaryHeap(byPriority, [
      { priority: 3, label: 'c' },
      { priority: 1, label: 'a' },
      { priority: 2, label: 'b' },
    ])

    expect(drain(heap).map((task) => task.label)).toEqual(['a', 'b', 'c'])
  })
})

describe('NaN under numberOrder', () => {
  it('drains NaN last from a min heap (AE3)', () => {
    const heap = minBinaryHeap(numberOrder, [3, Number.NaN, 1])

    const drained = drain(heap)

    expect(drained).toHaveLength(3)
    expect(drained[0]).toBe(1)
    expect(drained[1]).toBe(3)
    expect(Number.isNaN(drained[2])).toBe(true)
  })

  it('drains NaN first from a max heap', () => {
    const heap = maxBinaryHeap(numberOrder, [3, Number.NaN, 1])

    const drained = drain(heap)

    expect(drained).toHaveLength(3)
    expect(Number.isNaN(drained[0])).toBe(true)
    expect(drained[1]).toBe(3)
    expect(drained[2]).toBe(1)
  })
})

describe('undefined as an element', () => {
  // `undefined` is a legitimate element (KTD10): peek/pop throw rather than
  // return it on empty, so nothing about the contract excludes it. A custom
  // order totally orders it last; without the size-only pop guard this
  // fixture used to return the root twice and strand `undefined` forever.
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
    const heap = minBinaryHeap(undefinedLast, [3, undefined, 1])

    expect(heap.size).toBe(3)
    expect(drain(heap)).toEqual([1, 3, undefined])
  })

  it('keeps size truthful across undefined pops', () => {
    const heap = minBinaryHeap(undefinedLast, [undefined, 2, undefined, 1])

    heap.pop()

    expect(heap.size).toBe(3)

    heap.pop()

    expect(heap.size).toBe(2)
    expect(drain(heap)).toHaveLength(2)
  })
})

describe('large input', () => {
  it('drains a 100-element seeded permutation fully sorted', () => {
    const rng = splitmix32(0x600d)
    const data = Array.from({ length: 100 }, () => Math.floor(rng() * 1_000))

    const min = minBinaryHeap(numberOrder, data)
    expect(drain(min)).toEqual([...data].toSorted((a, b) => a - b))

    const max = maxBinaryHeap(numberOrder, data)
    expect(drain(max)).toEqual([...data].toSorted((a, b) => b - a))
  })
})

describe('internal state bridge', () => {
  it('throws FOREIGN_STRUCTURE for an object this package did not produce', () => {
    // The casts are the point: these objects are foreign by construction, and
    // the reader exists precisely to reject them.
    expectInvalidInput(() => getInternalState({} as BinaryHeap<number>), 'FOREIGN_STRUCTURE')
    expectInvalidInput(
      () => getInternalState({ kind: 'binary-min', size: 0 } as unknown as BinaryHeap<number>),
      'FOREIGN_STRUCTURE',
    )
  })

  it('is not enumerable on the public object', () => {
    const heap = minBinaryHeap(numberOrder, [777, 333])

    // Only the bridge is a symbol-keyed property, and it never appears in
    // string keys or JSON output; the public methods are enumerable as usual.
    const symbolKeys = Object.getOwnPropertySymbols(heap)

    expect(symbolKeys).toHaveLength(1)
    expect(Object.keys(heap)).toEqual(['kind', 'size', 'isEmpty', 'peek', 'pop', 'push'])
    expect(JSON.stringify(heap)).toBe('{"kind":"binary-min","size":2}')
  })

  it('exposes the live node array the structure mutates', () => {
    const heap = minBinaryHeap(numberOrder)

    heap.push(1)

    expect(getInternalState(heap).nodes).toEqual([1])
  })

  it('restoreBinaryHeap rebuilds around the exact array without reheapifying', () => {
    // [1, 30, 50, 20] is a valid min heap, but Floyd construction from the
    // same multiset produces a different layout, so an exact-layout match
    // proves restore did not reheapify.
    const nodes = [1, 30, 50, 20]
    const heap = restoreBinaryHeap('binary-min', numberOrder, nodes)

    expect(getInternalState(heap).nodes).toEqual([1, 30, 50, 20])
    expect(heap.kind).toBe('binary-min')
    expect(heap.size).toBe(4)

    // Read before draining: the array is captured by reference, so draining
    // the heap empties it — which the assertion after the drain pins.
    expect(nodes).toEqual([1, 30, 50, 20])

    expect(drain(heap)).toEqual([1, 20, 30, 50])
    expect(nodes).toEqual([])
  })
})

describe('invariant smoke loop', () => {
  it('holds after every operation of a seeded mixed sequence', () => {
    const rng = splitmix32(0x5eed)
    const heap = minBinaryHeap(numberOrder)
    const mirror: number[] = []

    for (let op = 0; op < 200; op += 1) {
      const value = Math.floor(rng() * 24)
      // `popped`/`expected` are only assigned on the pop branch; the
      // unconditional `expect` below then passes trivially
      // (`undefined` to be `undefined`) whenever the op was a push.
      let popped: number | undefined
      let expected: number | undefined

      if (mirror.length === 0 || rng() < 0.6) {
        heap.push(value)
        mirror.push(value)
      } else {
        expected = Math.min(...mirror)
        popped = heap.pop()
        mirror.splice(mirror.indexOf(expected), 1)
      }

      expect(popped).toBe(expected)
      assertHeapInvariant(numberOrder, heap)
      expect(heap.size).toBe(mirror.length)
      expect(heap.isEmpty()).toBe(mirror.length === 0)
    }

    // The final drain is nondecreasing and multiset-equivalent to the mirror.
    const drained = drain(heap)

    expect(drained).toEqual([...mirror].toSorted((a, b) => a - b))
  })
})

/** Drain `heap` via repeated `pop` until empty, preserving extraction order. */
function drain<A>(heap: BinaryHeap<A>): A[] {
  const drained: A[] = []

  while (!heap.isEmpty()) {
    drained.push(heap.pop())
  }

  return drained
}

/**
 * Assert the heap invariant over every parent-child pair of the internal
 * array, read through the state bridge, plus the `size`/array-length
 * agreement. Binary-specific: parent index arithmetic is `floor((i - 1) / 2)`.
 */
function assertHeapInvariant<A>(order: Order<A>, heap: BinaryHeap<A>): void {
  const { nodes } = getInternalState(heap)
  const isMin = heap.kind === 'binary-min'

  expect(heap.size).toBe(nodes.length)

  for (let child = 1; child < nodes.length; child += 1) {
    const parent = nodes[Math.floor((child - 1) / 2)]
    const comparison = order(parent, nodes[child])

    // Min heap: every parent is at most its child; max heap: at least.
    if (isMin ? comparison > 0 : comparison < 0) {
      throw new Error(
        `Heap invariant violated at child index ${child}: parent ${String(parent)} vs child ${String(nodes[child])}`,
      )
    }
  }
}
