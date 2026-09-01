import {
  HeapInvalidInputError,
  HeapParseError,
  type Heap,
  type Order,
  type PriorityQueue,
  deserializeHeapJson,
  deserializePriorityQueueJson,
  makeOrder,
  mapInputOrder,
  maxBinaryHeap,
  maxKHeap,
  maxKPriorityQueue,
  maxPriorityQueue,
  minBinaryHeap,
  minKHeap,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
  reverseOrder,
  serializeHeapJson,
  serializePriorityQueueJson,
  stringOrder,
} from 'src'
import { expectTypeOf } from 'vitest'
import { captureError, throughJson } from './helpers/harness'

const isNumber = (value: unknown): value is number => typeof value === 'number'

const isString = (value: unknown): value is string => typeof value === 'string'

const numberHeapOptions = { isElement: isNumber }

const numberStringPriorityQueueOptions = { isKey: isNumber, isValue: isString }

const decodeNumberHeap = (payload: unknown): Heap<number> =>
  deserializeHeapJson(payload, numberOrder, numberHeapOptions)

const decodeNumberStringPriorityQueue = (payload: unknown): PriorityQueue<number, string> =>
  deserializePriorityQueueJson(payload, numberOrder, numberStringPriorityQueueOptions)

const decodeHeapUnsafely = (payload: unknown): void => {
  // @ts-expect-error A number-only order cannot validate unknown heap elements.
  deserializeHeapJson(payload, numberOrder)
}

const decodePriorityQueueUnsafely = (payload: unknown): void => {
  // @ts-expect-error A number-only order cannot validate unknown priority-queue keys.
  deserializePriorityQueueJson(payload, numberOrder)
}

/** A total order on `number | undefined` that sorts `undefined` last — `undefined` is a legitimate element. */
const undefinedLast: Order<number | undefined> = makeOrder((self, that) => {
  if (self === undefined) {
    return that === undefined ? 0 : 1
  }

  if (that === undefined) {
    return -1
  }

  return self < that ? -1 : self > that ? 1 : 0
})

/** Drain `heap` via repeated `pop` until empty, preserving extraction order. */
function drainHeap<A>(heap: Heap<A>): A[] {
  const drained: A[] = []

  while (heap.size > 0) {
    drained.push(heap.pop())
  }

  return drained
}

/** Drain `queue` via repeated `popEntry` until empty, preserving extraction order. */
function drainEntries<V>(queue: PriorityQueue<number, V>): (readonly [number, V])[] {
  const drained: (readonly [number, V])[] = []

  while (queue.size > 0) {
    drained.push(queue.popEntry())
  }

  return drained
}

/**
 * Assert `fn` throws a `HeapParseError` with exactly `code` and a message
 * matching `pattern`. Unconditional, so the suite's lint rules stay
 * satisfied.
 */
function expectParseError(fn: () => void, code: string, pattern: RegExp): void {
  const error = captureError(fn)

  expect(error).toBeInstanceOf(HeapParseError)
  expect(error).toMatchObject({ packageName: '@knotkit/heap', code, message: expect.stringMatching(pattern) })
}

/** Assert `fn` throws a `HeapInvalidInputError` with exactly `code`. */
function expectInvalidInput(fn: () => void, code: string): void {
  const error = captureError(fn)

  expect(error).toBeInstanceOf(HeapInvalidInputError)
  expect(error).toMatchObject({ packageName: '@knotkit/heap', code })
}

/**
 * A Proxy over an array whose index reads (the numeric-key get trap) and
 * whose spread iterator disagree — the shape a hostile payload uses to make
 * validation and adoption read different content.
 */
function disagreeingProxy(indexValues: readonly unknown[], iteratorValues: readonly unknown[]): unknown[] {
  const backing = [...iteratorValues]

  return new Proxy(backing, {
    get(target, property) {
      // The iterator is bound to the target, so spreading the proxy yields
      // iteratorValues, not the trap's indexValues.
      if (property === Symbol.iterator) {
        return target[Symbol.iterator].bind(target)
      }

      const index = typeof property === 'string' ? Number(property) : Number.NaN

      if (Number.isInteger(index) && index >= 0 && index < indexValues.length) {
        return indexValues[index]
      }

      return Reflect.get(target, property)
    },
  })
}

/** An object whose stringification throws, exercising message sites that interpolate payload values. */
function unstringifiable(): object {
  return {
    toString() {
      throw new Error('boom')
    },
  }
}

const heapData = [30, 1, 50, 20, 10, 40]

const pqEntries: readonly (readonly [number, string])[] = [
  [5, 'a'],
  [1, 'b'],
  [3, 'c'],
  [2, 'd'],
]

type HeapRow = readonly [name: string, make: (data: number[]) => Heap<number>, arity: number | undefined]

const heapRows: readonly HeapRow[] = [
  ['minBinaryHeap', (data) => minBinaryHeap(numberOrder, data), undefined],
  ['maxBinaryHeap', (data) => maxBinaryHeap(numberOrder, data), undefined],
  ['minKHeap(4)', (data) => minKHeap(4, numberOrder, data), 4],
  ['maxKHeap(4)', (data) => maxKHeap(4, numberOrder, data), 4],
]

type PqRow = readonly [
  name: string,
  make: (entries: readonly (readonly [number, string])[]) => PriorityQueue<number, string>,
  arity: number | undefined,
]

const pqRows: readonly PqRow[] = [
  ['minPriorityQueue', (entries) => minPriorityQueue(numberOrder, entries), undefined],
  ['maxPriorityQueue', (entries) => maxPriorityQueue(numberOrder, entries), undefined],
  ['minKPriorityQueue(4)', (entries) => minKPriorityQueue(4, numberOrder, entries), 4],
  ['maxKPriorityQueue(4)', (entries) => maxKPriorityQueue(4, numberOrder, entries), 4],
]

describe('round trip', () => {
  it.each(heapRows)('round-trips %s through JSON with identical kind, arity, size, and drain', (_name, make, arity) => {
    const heap = make(heapData)
    const payload = serializeHeapJson(heap)
    const restored = deserializeHeapJson(throughJson(payload), numberOrder)

    expect(restored.kind).toBe(heap.kind)
    expect(restored.size).toBe(heap.size)
    expect((restored as { readonly arity?: number }).arity).toBe(arity)
    expect(drainHeap(restored)).toEqual(drainHeap(heap))
  })

  it.each(pqRows)('round-trips %s through JSON with identical kind, arity, size, and entries', (_name, make, arity) => {
    const queue = make(pqEntries)
    const payload = serializePriorityQueueJson(queue)
    const restored = deserializePriorityQueueJson(throughJson(payload), numberOrder)

    expect(restored.kind).toBe(queue.kind)
    expect(restored.size).toBe(queue.size)
    expect((restored as { readonly arity?: number }).arity).toBe(arity)
    expect(restored.peekEntry()).toEqual(queue.peekEntry())
    expect(drainEntries(restored)).toEqual(drainEntries(queue))
  })

  it('round-trips an empty heap and an empty priority queue', () => {
    const heap = deserializeHeapJson(throughJson(serializeHeapJson(minBinaryHeap(numberOrder))), numberOrder)
    const queue = deserializePriorityQueueJson(
      throughJson(serializePriorityQueueJson(minPriorityQueue(numberOrder))),
      numberOrder,
    )

    expect(heap.size).toBe(0)
    expect(queue.size).toBe(0)
  })

  it('keeps canonical keys and survives structuredClone', () => {
    const binary = serializeHeapJson(minBinaryHeap(numberOrder, heapData))
    const kAry = serializeHeapJson(minKHeap(4, numberOrder, heapData))
    const queue = serializePriorityQueueJson(minPriorityQueue(numberOrder, pqEntries))
    const cloned = structuredClone(queue)

    expect(Object.keys(binary)).toEqual(['schemaVersion', 'kind', 'nodes'])
    expect(Object.keys(kAry)).toEqual(['schemaVersion', 'kind', 'arity', 'nodes'])
    expect(Object.keys(queue)).toEqual(['schemaVersion', 'kind', 'entries'])
    expect(drainEntries(deserializePriorityQueueJson(cloned, numberOrder))).toEqual(
      drainEntries(minPriorityQueue(numberOrder, pqEntries)),
    )
  })
})

describe('serialize rejects foreign structures', () => {
  it('throws FOREIGN_STRUCTURE from serializeHeapJson for an object without the state bridge', () => {
    const impostor = { schemaVersion: 1, kind: 'binary-min', size: 3 }

    expectInvalidInput(() => serializeHeapJson(impostor as unknown as Heap<number>), 'FOREIGN_STRUCTURE')
  })

  it('throws FOREIGN_STRUCTURE from serializePriorityQueueJson for an object without the state bridge', () => {
    const impostor = { schemaVersion: 1, kind: 'binary-priority-queue-min', size: 3 }

    expectInvalidInput(
      () => serializePriorityQueueJson(impostor as unknown as PriorityQueue<number, string>),
      'FOREIGN_STRUCTURE',
    )
  })

  it('throws FOREIGN_STRUCTURE for class instances this package did not produce', () => {
    expectInvalidInput(() => serializeHeapJson(new Date() as unknown as Heap<number>), 'FOREIGN_STRUCTURE')
    expectInvalidInput(
      () => serializePriorityQueueJson(new Map() as unknown as PriorityQueue<number, string>),
      'FOREIGN_STRUCTURE',
    )
  })

  it('throws FOREIGN_STRUCTURE when a heap reaches serializePriorityQueueJson and vice versa', () => {
    // The state bridge is package-wide, so the symbol alone cannot tell the
    // families apart — the kind discriminant does.
    const heap = minBinaryHeap(numberOrder, [1, 2])
    const queue = minPriorityQueue(numberOrder, [[1, 'a']])

    expectInvalidInput(
      () => serializePriorityQueueJson(heap as unknown as PriorityQueue<number, string>),
      'FOREIGN_STRUCTURE',
    )
    expectInvalidInput(() => serializeHeapJson(queue as unknown as Heap<number>), 'FOREIGN_STRUCTURE')
  })
})

describe('deserializeHeapJson validation', () => {
  it('rejects missing and unsupported schema versions', () => {
    for (const schemaVersion of [undefined, 0, 2, '1']) {
      expectParseError(
        () => decodeNumberHeap({ schemaVersion, kind: 'binary-min', nodes: [] }),
        'UNSUPPORTED_SCHEMA_VERSION',
        /schema version/,
      )
    }
  })

  it('rejects a non-object payload with INVALID_SHAPE', () => {
    for (const payload of ['x', 42, null, true]) {
      expectParseError(() => decodeNumberHeap(payload), 'INVALID_SHAPE', /must be an object/)
    }
  })

  it('rejects an unknown kind, naming it', () => {
    for (const kind of ['bin-min', 'pq-min', '', 'binary', 'k-min-max']) {
      expectParseError(
        () => decodeNumberHeap({ schemaVersion: 1, kind, nodes: [] }),
        'UNKNOWN_KIND',
        new RegExp(`Unknown heap kind: ${kind}`),
      )
    }
  })

  it('rejects a priority-queue kind inside deserializeHeapJson, and a heap kind inside deserializePriorityQueueJson', () => {
    expectParseError(
      () => decodeNumberHeap({ schemaVersion: 1, kind: 'binary-priority-queue-min', entries: [] }),
      'UNKNOWN_KIND',
      /binary-priority-queue-min/,
    )
    expectParseError(
      () => decodeNumberHeap({ schemaVersion: 1, kind: 'k-priority-queue-min', arity: 3, entries: [] }),
      'UNKNOWN_KIND',
      /k-priority-queue-min/,
    )
    expectParseError(
      () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: 'binary-min', nodes: [] }),
      'UNKNOWN_KIND',
      /binary-min/,
    )
    expectParseError(
      () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: 'k-max', arity: 3, nodes: [] }),
      'UNKNOWN_KIND',
      /k-max/,
    )
  })

  it('rejects missing or mistyped nodes with MISSING_NODES', () => {
    expectParseError(() => decodeNumberHeap({ schemaVersion: 1, kind: 'binary-min' }), 'MISSING_NODES', /nodes array/)
    expectParseError(
      () => decodeNumberHeap({ schemaVersion: 1, kind: 'binary-min', nodes: 'nope' }),
      'MISSING_NODES',
      /nodes array/,
    )
    expectParseError(
      () => decodeNumberHeap({ schemaVersion: 1, kind: 'k-min', arity: 3 }),
      'MISSING_NODES',
      /nodes array/,
    )
  })

  it('rejects an unsafe or missing arity on k kinds with INVALID_ARITY', () => {
    for (const arity of [1, 0, -2, 2.5, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      expectParseError(
        () => decodeNumberHeap({ schemaVersion: 1, kind: 'k-min', arity, nodes: [] }),
        'INVALID_ARITY',
        /safe integer >= 2/,
      )
    }
  })

  it('ignores an arity field on a binary payload — extra fields are lenient', () => {
    const restored = decodeNumberHeap({ schemaVersion: 1, kind: 'binary-min', arity: 9, nodes: [1, 2] })

    expect(restored.size).toBe(2)
    expect(drainHeap(restored)).toEqual([1, 2])
  })

  it('rejects an element that fails isElement with INVALID_ELEMENT, naming the index', () => {
    expectParseError(
      () =>
        deserializeHeapJson({ schemaVersion: 1, kind: 'binary-min', nodes: [1, 'x', 3] }, numberOrder, {
          isElement: isNumber,
        }),
      'INVALID_ELEMENT',
      /index 1/,
    )
  })
})

describe('deserializePriorityQueueJson validation', () => {
  it('rejects missing and unsupported schema versions', () => {
    for (const schemaVersion of [undefined, 0, 2, '1']) {
      expectParseError(
        () => decodeNumberStringPriorityQueue({ schemaVersion, kind: 'binary-priority-queue-min', entries: [] }),
        'UNSUPPORTED_SCHEMA_VERSION',
        /schema version/,
      )
    }
  })

  it('rejects a non-object payload with INVALID_SHAPE', () => {
    for (const payload of ['x', 42, null]) {
      expectParseError(() => decodeNumberStringPriorityQueue(payload), 'INVALID_SHAPE', /must be an object/)
    }
  })

  it('rejects an unknown kind, naming it', () => {
    for (const kind of ['binary-priority-queue', 'binary-min', '', 'k-priority-queue']) {
      expectParseError(
        () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind, entries: [] }),
        'UNKNOWN_KIND',
        new RegExp(`Unknown priority-queue kind: ${kind}`),
      )
    }
  })

  it('rejects missing or mistyped entries with MISSING_ENTRIES', () => {
    expectParseError(
      () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: 'binary-priority-queue-min' }),
      'MISSING_ENTRIES',
      /entries array/,
    )
    expectParseError(
      () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: 'binary-priority-queue-min', entries: 7 }),
      'MISSING_ENTRIES',
      /entries array/,
    )
    expectParseError(
      () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: 'k-priority-queue-min', arity: 3 }),
      'MISSING_ENTRIES',
      /entries array/,
    )
  })

  it('rejects an unsafe or missing arity on k kinds with INVALID_ARITY', () => {
    for (const arity of [1, 0, 2.5, Number.NaN, undefined]) {
      expectParseError(
        () => decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: 'k-priority-queue-min', arity, entries: [] }),
        'INVALID_ARITY',
        /safe integer >= 2/,
      )
    }
  })

  it('rejects an entry that is not a [key, value] pair with INVALID_SHAPE, naming the index', () => {
    expectParseError(
      () =>
        decodeNumberStringPriorityQueue({
          schemaVersion: 1,
          kind: 'binary-priority-queue-min',
          entries: [[1, 'a'], [2]],
        }),
      'INVALID_SHAPE',
      /entry index 1/,
    )

    expectParseError(
      () =>
        decodeNumberStringPriorityQueue({
          schemaVersion: 1,
          kind: 'binary-priority-queue-min',
          entries: [[1, 'a'], 'nope'],
        }),
      'INVALID_SHAPE',
      /entry index 1/,
    )

    expectParseError(
      () =>
        decodeNumberStringPriorityQueue({
          schemaVersion: 1,
          kind: 'binary-priority-queue-min',
          entries: [
            [1, 'a'],
            [2, 'b', 'extra'],
          ],
        }),
      'INVALID_SHAPE',
      /entry index 1/,
    )
  })

  it('rejects keys and values failing their guards, naming the entry index', () => {
    expectParseError(
      () =>
        deserializePriorityQueueJson(
          {
            schemaVersion: 1,
            kind: 'binary-priority-queue-min',
            entries: [
              [1, 'a'],
              ['b', 'c'],
            ],
          },
          numberOrder,
          { isKey: isNumber, isValue: isString },
        ),
      'INVALID_KEY',
      /index 1/,
    )

    expectParseError(
      () =>
        deserializePriorityQueueJson(
          {
            schemaVersion: 1,
            kind: 'binary-priority-queue-min',
            entries: [
              [1, 'a'],
              [2, 3],
            ],
          },
          numberOrder,
          { isKey: isNumber, isValue: isString },
        ),
      'INVALID_VALUE',
      /index 1/,
    )
  })

  it('rejects duplicate values with DUPLICATE_VALUE, naming the index', () => {
    expectParseError(
      () =>
        deserializePriorityQueueJson(
          {
            schemaVersion: 1,
            kind: 'binary-priority-queue-min',
            entries: [
              [1, 'a'],
              [2, 'a'],
            ],
          },
          numberOrder,
        ),
      'DUPLICATE_VALUE',
      /index 1/,
    )
  })

  it('rejects duplicates under SameValueZero, not reference equality', () => {
    expectParseError(
      () =>
        deserializePriorityQueueJson(
          {
            schemaVersion: 1,
            kind: 'binary-priority-queue-min',
            entries: [
              [1, 0],
              [2, -0],
            ],
          },
          numberOrder,
        ),
      'DUPLICATE_VALUE',
      /index 1/,
    )

    expectParseError(
      () =>
        deserializePriorityQueueJson(
          {
            schemaVersion: 1,
            kind: 'binary-priority-queue-min',
            entries: [
              [1, Number.NaN],
              [2, Number.NaN],
            ],
          },
          numberOrder,
        ),
      'DUPLICATE_VALUE',
      /index 1/,
    )
  })
})

describe('heap invariant validation', () => {
  it('rejects a descending array restored as a min heap, naming the first violating index', () => {
    expectParseError(
      () => deserializeHeapJson({ schemaVersion: 1, kind: 'binary-min', nodes: [4, 3, 2, 1] }, numberOrder),
      'HEAP_INVARIANT_VIOLATION',
      /index 1/,
    )
  })

  it('rejects a mid-array violation whose root is fine, naming the offending index', () => {
    // parent 5 at index 1 sits above child 3 at index 3; the root pair is valid.
    expectParseError(
      () => deserializeHeapJson({ schemaVersion: 1, kind: 'binary-min', nodes: [1, 5, 2, 3, 6, 4] }, numberOrder),
      'HEAP_INVARIANT_VIOLATION',
      /index 3/,
    )
  })

  it('rejects k-ary violations under k-ary index arithmetic', () => {
    // arity 3: parent of index 1 is 0; node 1 above node 0 violates a min layout.
    expectParseError(
      () => deserializeHeapJson({ schemaVersion: 1, kind: 'k-min', arity: 3, nodes: [1, 0, 2, 3, 4] }, numberOrder),
      'HEAP_INVARIANT_VIOLATION',
      /index 1/,
    )
  })

  it('uses the payload arity, not binary arithmetic, when walking parent pairs', () => {
    // Under k = 3 the parent of index 5 is 1, so 9 above 4 violates. Under
    // binary arithmetic the parent of 5 is 2, and 2 <= 4 holds — the same
    // array is a valid binary heap.
    expectParseError(
      () => deserializeHeapJson({ schemaVersion: 1, kind: 'k-min', arity: 3, nodes: [1, 9, 2, 9, 9, 4] }, numberOrder),
      'HEAP_INVARIANT_VIOLATION',
      /index 5/,
    )

    const asBinary = deserializeHeapJson(
      { schemaVersion: 1, kind: 'binary-min', nodes: [1, 9, 2, 9, 9, 4] },
      numberOrder,
    )

    expect(asBinary.size).toBe(6)
  })

  it('rejects max-kind violations under the max direction', () => {
    expectParseError(
      () => deserializeHeapJson({ schemaVersion: 1, kind: 'binary-max', nodes: [1, 2] }, numberOrder),
      'HEAP_INVARIANT_VIOLATION',
      /index 1/,
    )
  })

  it('rejects a priority-queue payload whose keys violate the invariant, naming the entry index', () => {
    expectParseError(
      () =>
        deserializePriorityQueueJson(
          {
            schemaVersion: 1,
            kind: 'binary-priority-queue-min',
            entries: [
              [2, 'a'],
              [0, 'b'],
            ],
          },
          numberOrder,
        ),
      'HEAP_INVARIANT_VIOLATION',
      /entry index 1/,
    )
  })

  it('rejects a min payload restored under a reversed order rather than restoring garbage', () => {
    const payload = serializeHeapJson(minBinaryHeap(numberOrder, [30, 1, 50, 20]))

    expectParseError(
      () => deserializeHeapJson(payload, reverseOrder(numberOrder)),
      'HEAP_INVARIANT_VIOLATION',
      /index 1/,
    )
  })

  it('rejects a string payload restored under a disagreeing projection order', () => {
    const byLength = mapInputOrder(numberOrder, (value: string) => value.length)
    // ['aa', 'b', 'ab'] is a valid stringOrder min heap; 'aa' (length 2) above 'b' (length 1) violates byLength.
    expectParseError(
      () => deserializeHeapJson({ schemaVersion: 1, kind: 'binary-min', nodes: ['aa', 'b', 'ab'] }, byLength),
      'HEAP_INVARIANT_VIOLATION',
      /index 1/,
    )
  })
})

describe('hostile payloads: validation and adoption read one array', () => {
  it('rejects a payload whose iterator yields an invalid heap even though its index reads look valid', () => {
    const nodes = disagreeingProxy([1, 2, 3], [3, 2, 1])

    expectParseError(
      () => decodeNumberHeap({ schemaVersion: 1, kind: 'binary-min', nodes }),
      'HEAP_INVARIANT_VIOLATION',
      /index 1/,
    )
  })

  it('restores the iterator-yielded values when the index reads disagree, not the index reads', () => {
    const nodes = disagreeingProxy([3, 2, 1], [1, 2, 3])

    const restored = decodeNumberHeap({ schemaVersion: 1, kind: 'binary-min', nodes })

    expect(serializeHeapJson(restored).nodes).toEqual([1, 2, 3])
    expect(drainHeap(restored)).toEqual([1, 2, 3])
  })
})

describe('hostile payloads: throwing stringification cannot escape the validation path', () => {
  it('rejects a heap kind whose String() throws with UNKNOWN_KIND, never a raw TypeError', () => {
    const error = captureError(() => decodeNumberHeap({ schemaVersion: 1, kind: unstringifiable(), nodes: [] }))

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'UNKNOWN_KIND', message: expect.stringContaining('[unstringifiable]') })
  })

  it('rejects a priority-queue kind whose String() throws with UNKNOWN_KIND', () => {
    const error = captureError(() =>
      decodeNumberStringPriorityQueue({ schemaVersion: 1, kind: unstringifiable(), entries: [] }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'UNKNOWN_KIND', message: expect.stringContaining('[unstringifiable]') })
  })

  it('rejects a heap arity whose String() throws with INVALID_ARITY', () => {
    const error = captureError(() =>
      decodeNumberHeap({ schemaVersion: 1, kind: 'k-min', arity: unstringifiable(), nodes: [] }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'INVALID_ARITY', message: expect.stringContaining('[unstringifiable]') })
  })

  it('rejects a priority-queue arity whose String() throws with INVALID_ARITY', () => {
    const error = captureError(() =>
      decodeNumberStringPriorityQueue({
        schemaVersion: 1,
        kind: 'k-priority-queue-min',
        arity: unstringifiable(),
        entries: [],
      }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'INVALID_ARITY', message: expect.stringContaining('[unstringifiable]') })
  })

  it('reports an invariant violation over throwing-toString elements without escaping', () => {
    // Two distinct unstringifiable objects, so makeOrder's referential
    // short-circuit never fires; the always-1 order violates at index 1 and
    // the violation message must stringify both elements safely.
    const alwaysGreater = makeOrder<object>(() => 1)
    const payload = { schemaVersion: 1, kind: 'binary-min', nodes: [unstringifiable(), unstringifiable()] }

    const error = captureError(() =>
      deserializeHeapJson(payload, alwaysGreater, {
        isElement: (value): value is object => typeof value === 'object' && value !== null,
      }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({
      code: 'HEAP_INVARIANT_VIOLATION',
      message: expect.stringContaining('[unstringifiable]'),
    })
  })
})

describe('direction lives in the payload kind', () => {
  it('restores a max-kind payload with the plain base order and drains descending', () => {
    const payload = serializeHeapJson(maxBinaryHeap(numberOrder, heapData))
    const restored = deserializeHeapJson(throughJson(payload), numberOrder)

    expect(restored.kind).toBe('binary-max')
    expect(drainHeap(restored)).toEqual([...heapData].toSorted((a, b) => a - b).toReversed())
  })

  it('restores a max priority queue with the plain base order', () => {
    const payload = serializePriorityQueueJson(maxPriorityQueue(numberOrder, pqEntries))
    const restored = deserializePriorityQueueJson(throughJson(payload), numberOrder)

    expect(restored.kind).toBe('binary-priority-queue-max')
    expect(drainEntries(restored).map(([, value]) => value)).toEqual(['a', 'c', 'd', 'b'])
  })
})

describe('wrong-order acceptance is the documented limitation', () => {
  it('accepts a payload whose invariant happens to hold under a different order, then follows the supplied order', () => {
    const payload = serializeHeapJson(minBinaryHeap(numberOrder, [30, 1, 50, 20]))

    // A constant order holds every invariant trivially, so it is accepted —
    // comparator identity cannot be verified; the caller owns it.
    const constant = makeOrder<number>(() => 0)
    const restored = deserializeHeapJson(payload, constant)

    expect(restored.size).toBe(4)

    restored.push(7)

    expect(restored.size).toBe(5)
    expect(drainHeap(restored).toSorted((a, b) => a - b)).toEqual([1, 7, 20, 30, 50])
  })
})

describe('defensive copies', () => {
  it('does not change a captured heap payload when the original heap mutates afterward', () => {
    const heap = minBinaryHeap(numberOrder, [2, 1])
    const payload = serializeHeapJson(heap)

    heap.push(99)
    heap.pop()

    expect(payload.nodes).toEqual([1, 2])
  })

  it('does not change a restored heap when the payload mutates afterward', () => {
    const payload = serializeHeapJson(minBinaryHeap(numberOrder, [2, 1]))
    const restored = deserializeHeapJson(payload, numberOrder)

    const mutableNodes = payload.nodes as number[]
    mutableNodes.push(77)
    mutableNodes[0] = 42

    expect(restored.size).toBe(2)
    expect(drainHeap(restored)).toEqual([1, 2])
  })

  it('does not change a captured priority-queue payload when the original queue mutates afterward', () => {
    const queue = minPriorityQueue(numberOrder, [
      [2, 'a'],
      [1, 'b'],
    ])
    const payload = serializePriorityQueueJson(queue)

    queue.push(9, 'c')
    queue.updateKey(0, 'a')

    expect(payload.entries).toEqual([
      [1, 'b'],
      [2, 'a'],
    ])
  })

  it('does not change a restored priority queue when the payload mutates afterward', () => {
    const payload = serializePriorityQueueJson(
      minPriorityQueue(numberOrder, [
        [2, 'a'],
        [1, 'b'],
      ]),
    )
    const restored = deserializePriorityQueueJson(payload, numberOrder)

    const mutableEntries = payload.entries as [number, string][]
    mutableEntries.push([7, 'z'])

    expect(restored.size).toBe(2)
    expect(drainEntries(restored)).toEqual([
      [1, 'b'],
      [2, 'a'],
    ])
  })
})

describe('elements JSON cannot represent', () => {
  it('round-trips undefined elements without JSON, since throwing is reserved for empty heaps', () => {
    const heap = minBinaryHeap(undefinedLast, [3, undefined, 1])
    const restored = deserializeHeapJson(serializeHeapJson(heap), undefinedLast)

    expect(restored.size).toBe(3)
    expect(drainHeap(restored)).toEqual([1, 3, undefined])
  })

  it('round-trips NaN elements without JSON', () => {
    const heap = minBinaryHeap(numberOrder, [3, Number.NaN, 1])
    const restored = deserializeHeapJson(serializeHeapJson(heap), numberOrder)

    expect(restored.size).toBe(3)

    const drained = drainHeap(restored)

    expect(drained[0]).toBe(1)
    expect(drained[1]).toBe(3)
    expect(Number.isNaN(drained[2])).toBe(true)
  })
})

describe('untyped input', () => {
  const unknownOrder: Order<unknown> = makeOrder((self, that) => String(self).localeCompare(String(that)))

  it('restores a Heap<unknown> without guards when the order accepts unknown values', () => {
    const decoded: unknown = throughJson(serializeHeapJson(minBinaryHeap(numberOrder, [2, 1])))
    const restored = deserializeHeapJson(decoded, unknownOrder)

    expectTypeOf(restored).toEqualTypeOf<Heap<unknown>>()
    expect(restored.size).toBe(2)
    expect(restored.pop()).toBe(1)
  })

  it('restores a PriorityQueue<unknown, unknown> without guards when the key order accepts unknown values', () => {
    const decoded: unknown = throughJson(
      serializePriorityQueueJson(
        minPriorityQueue(numberOrder, [
          [2, 'a'],
          [1, 'b'],
        ]),
      ),
    )
    const restored = deserializePriorityQueueJson(decoded, unknownOrder)

    expectTypeOf(restored).toEqualTypeOf<PriorityQueue<unknown, unknown>>()
    expect(restored.size).toBe(2)
    expect(restored.popEntry()).toEqual([1, 'b'])
  })

  it('requires guards before applying a narrower order to unknown payload values', () => {
    expectTypeOf(decodeHeapUnsafely).toEqualTypeOf<(payload: unknown) => void>()
    expectTypeOf(decodePriorityQueueUnsafely).toEqualTypeOf<(payload: unknown) => void>()
  })

  it('narrows through guards when decoding an unknown heap payload', () => {
    const decoded: unknown = throughJson(serializeHeapJson(minBinaryHeap(numberOrder, [2, 1])))

    const restored = deserializeHeapJson(decoded, numberOrder, { isElement: isNumber })

    expect(restored.size).toBe(2)
    expect(drainHeap(restored)).toEqual([1, 2])
  })

  it('narrows keys and values through guards when decoding an unknown priority-queue payload', () => {
    const decoded: unknown = throughJson(
      serializePriorityQueueJson(
        minPriorityQueue(numberOrder, [
          [2, 'a'],
          [1, 'b'],
        ]),
      ),
    )

    const restored = deserializePriorityQueueJson(decoded, numberOrder, numberStringPriorityQueueOptions)

    expectTypeOf(restored).toEqualTypeOf<PriorityQueue<number, string>>()
    expect(drainEntries(restored)).toEqual([
      [1, 'b'],
      [2, 'a'],
    ])
  })
})

describe('string elements', () => {
  it('round-trips a string heap through JSON under stringOrder', () => {
    const heap = minBinaryHeap(stringOrder, ['pear', 'apple', 'fig'])
    const restored = deserializeHeapJson(throughJson(serializeHeapJson(heap)), stringOrder)

    expect(restored.kind).toBe('binary-min')

    const drained: string[] = []

    while (restored.size > 0) {
      drained.push(restored.pop())
    }

    expect(drained).toEqual(['apple', 'fig', 'pear'])
  })
})

/** An order that throws on any invocation, pinning must-not-compare paths. */
function makeThrowingOrder<T>(): Order<T> {
  return (self, that) => {
    throw new Error(`order must not be invoked on this path: ${String(self)} vs ${String(that)}`)
  }
}

describe('guards run before the supplied order is ever invoked', () => {
  // The contract promises validation order: element/key/value guards run
  // before the caller-supplied order is invoked to walk the heap invariant.
  // If a guard failure were checked after the invariant walk, a payload
  // carrying an element the guard rejects (but which the order would happily
  // compare) would either run user comparison code on unvalidated data or
  // surface the wrong error code. A throwing order pins the ordering: it
  // must never fire on the guard-failure path, and must fire on the
  // success path (proving the walk did run).
  const throwingOrder: Order<number> = makeThrowingOrder()

  it('rejects a failing heap element guard without invoking the order', () => {
    const payload = throughJson(serializeHeapJson(minBinaryHeap(numberOrder, [2, 1])))

    const error = captureError(() =>
      deserializeHeapJson(payload, throwingOrder, { isElement: (value): value is number => typeof value === 'string' }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'INVALID_ELEMENT' })
  })

  it('rejects a failing PQ key guard without invoking the key order', () => {
    const payload = throughJson(
      serializePriorityQueueJson(
        minPriorityQueue(numberOrder, [
          [2, 'a'],
          [1, 'b'],
        ]),
      ),
    )

    const error = captureError(() =>
      deserializePriorityQueueJson(payload, throwingOrder, {
        isKey: (value): value is number => typeof value === 'string',
        isValue: (value): value is string => typeof value === 'string',
      }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'INVALID_KEY' })
  })

  it('rejects a failing PQ value guard without invoking the key order', () => {
    const payload = throughJson(
      serializePriorityQueueJson(
        minPriorityQueue(numberOrder, [
          [2, 'a'],
          [1, 'b'],
        ]),
      ),
    )

    const error = captureError(() =>
      deserializePriorityQueueJson(payload, throwingOrder, {
        isKey: (value): value is number => typeof value === 'number',
        isValue: (value): value is string => typeof value === 'number',
      }),
    )

    expect(error).toBeInstanceOf(HeapParseError)
    expect(error).toMatchObject({ code: 'INVALID_VALUE' })
  })

  it('invokes the order on the success path, proving the invariant walk ran', () => {
    const payload = throughJson(serializeHeapJson(minBinaryHeap(numberOrder, [2, 1])))

    // If validation never reached the invariant walk, this restore would
    // silently skip it; the counting order distinguishes "validated" from
    // "skipped".
    let invocations = 0
    const countingOrder: Order<number> = (self, that) => {
      invocations += 1
      return numberOrder(self, that)
    }

    const restored = deserializeHeapJson(payload, countingOrder, { isElement: isNumber })

    expect(restored.size).toBe(2)
    expect(invocations).toBeGreaterThan(0)
  })
})
