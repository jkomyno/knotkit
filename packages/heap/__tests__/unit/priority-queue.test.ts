import { splitmix32 } from '@knotkit/prng'
import {
  type Order,
  type PriorityQueue,
  makeOrder,
  maxKPriorityQueue,
  maxPriorityQueue,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
  reverseOrder,
  stringOrder,
} from 'src'
import { type PQEntry, getInternalState, restoreBinaryPriorityQueue, restoreKPriorityQueue } from 'src/priority-queue'
import { drainEntries, expectInvalidInput } from './helpers/harness'
/**
 * Compatibility fixture: keys 0..6 paired with the letters of "minheap" in
 * the order the old package's tests used them.
 */
const MINHEAP_ENTRIES: ReadonlyArray<readonly [number, string]> = [
  [5, 'm'],
  [4, 'i'],
  [1, 'n'],
  [3, 'h'],
  [6, 'e'],
  [0, 'a'],
  [2, 'p'],
]

/** The same fixture, ordered by ascending key. */
const MIN_DRAIN: ReadonlyArray<readonly [number, string]> = [
  [0, 'a'],
  [1, 'n'],
  [2, 'p'],
  [3, 'h'],
  [4, 'i'],
  [5, 'm'],
  [6, 'e'],
]

/**
 * One priority-queue factory per row: both directions, the binary layout,
 * and the k-ary layout at two arities, so the whole behavioral suite runs
 * against all six.
 *
 * `effective` is the factory's effective key order — the base order for min
 * kinds, `reverseOrder` of it for max kinds — so direction-agnostic
 * assertions (drain order, updateKey directions, invariant checks) read the
 * same for every row.
 */
type PQFactoryRow = readonly [
  name: string,
  make: (entries?: Iterable<readonly [number, string]>) => PriorityQueue<number, string>,
  effective: Order<number>,
]

const pqFactories: readonly PQFactoryRow[] = [
  ['minPriorityQueue', (entries) => minPriorityQueue(numberOrder, entries), numberOrder],
  ['maxPriorityQueue', (entries) => maxPriorityQueue(numberOrder, entries), reverseOrder(numberOrder)],
  ['minKPriorityQueue(2)', (entries) => minKPriorityQueue(2, numberOrder, entries), numberOrder],
  ['minKPriorityQueue(4)', (entries) => minKPriorityQueue(4, numberOrder, entries), numberOrder],
  ['maxKPriorityQueue(2)', (entries) => maxKPriorityQueue(2, numberOrder, entries), reverseOrder(numberOrder)],
  ['maxKPriorityQueue(4)', (entries) => maxKPriorityQueue(4, numberOrder, entries), reverseOrder(numberOrder)],
]

/**
 * The value (with its key) whose key is best under `effective` — the entry
 * `pop` must return next. The caller guarantees `mirror` is non-empty.
 */
function bestEntry(mirror: ReadonlyMap<string, number>, effective: Order<number>): readonly [string, number] {
  let value = ''
  let key = 0
  let found = false

  for (const [candidateValue, candidateKey] of mirror) {
    if (!found || effective(key, candidateKey) > 0) {
      value = candidateValue
      key = candidateKey
      found = true
    }
  }

  return [value, key]
}

/**
 * Assert every invariant the internal layout promises: the heap property
 * over entry keys (walked with this layout's arity), the size/array-length
 * agreement, and — read behaviorally, through the public API — that the
 * value-index overlay points every resident value at its own live entry: a
 * stale or ghost overlay entry would make `has` lie or `keyOf` return
 * another entry's key.
 */
function assertPqConsistency(pq: PriorityQueue<number, string>, effective: Order<number>): void {
  const { nodes } = getInternalState(pq)
  const arity = 'arity' in pq ? pq.arity : 2

  expect(pq.size).toBe(nodes.length)

  for (let child = 1; child < nodes.length; child += 1) {
    const parent = nodes[Math.floor((child - 1) / arity)]

    // `effective` already encodes direction: a violation is any parent that
    // compares greater than its child.
    expect(effective(parent.key, nodes[child].key)).not.toBe(1)
  }

  for (const entry of nodes) {
    expect(pq.has(entry.value)).toBe(true)
    expect(pq.keyOf(entry.value)).toBe(entry.key)
  }
}

/** Map `NaN` to a sentinel so arrays containing it compare with `toEqual`. Module scope per the lint rule. */
const nanToSentinel = (key: number): number | 'NaN' => (Number.isNaN(key) ? 'NaN' : key)

describe.each(pqFactories)('%s', (_name, make, effective) => {
  it('throws EMPTY from peek, pop, peekEntry, and popEntry when empty', () => {
    const pq = make()

    expect(pq.size).toBe(0)
    expectInvalidInput(() => pq.peek(), 'EMPTY')
    expectInvalidInput(() => pq.pop(), 'EMPTY')
    expectInvalidInput(() => pq.peekEntry(), 'EMPTY')
    expectInvalidInput(() => pq.popEntry(), 'EMPTY')
  })

  it('builds from the compatibility fixture and drains in effective key order', () => {
    const pq = make(MINHEAP_ENTRIES)

    expect(pq.size).toBe(7)

    const drained = drainEntries(pq)

    // Keys are unique in this fixture, so the drain is exactly the entries
    // sorted by effective key.
    expect(drained).toEqual([...MINHEAP_ENTRIES].toSorted((left, right) => effective(left[0], right[0])))
    expect(pq.size).toBe(0)
  })

  it('peek and peekEntry are non-destructive and return fresh tuples', () => {
    const pq = make(MINHEAP_ENTRIES)
    const rootKey = effective(0, 6) < 0 ? 0 : 6
    const rootValue = rootKey === 0 ? 'a' : 'e'

    expect(pq.peek()).toBe(rootValue)
    expect(pq.peekEntry()).toEqual([rootKey, rootValue])

    const first = pq.peekEntry()

    // A fresh tuple per call, not a shared one...
    expect(first).not.toBe(pq.peekEntry())

    // ...so mutating a returned tuple cannot corrupt the queue.
    ;(first as [number, string])[0] = 999
    expect(pq.peekEntry()).toEqual([rootKey, rootValue])
    expect(pq.size).toBe(7)
  })

  it('pushes individual entries while has and keyOf reflect state', () => {
    const pq = make()

    pq.push(3, 'c')
    pq.push(1, 'a')
    pq.push(2, 'b')

    expect(pq.size).toBe(3)
    expect(pq.has('a')).toBe(true)
    expect(pq.has('b')).toBe(true)
    expect(pq.has('c')).toBe(true)
    expect(pq.has('d')).toBe(false)
    expect(pq.keyOf('a')).toBe(1)
    expect(pq.keyOf('b')).toBe(2)
    expect(pq.keyOf('c')).toBe(3)

    const best = bestEntry(
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]),
      effective,
    )

    expect(pq.peek()).toBe(best[0])
    expect(pq.peekEntry()).toEqual([best[1], best[0]])
  })

  it('keyOf and updateKey throw VALUE_NOT_FOUND for an absent value', () => {
    const pq = make([[1, 'a']])

    expectInvalidInput(() => pq.keyOf('missing'), 'VALUE_NOT_FOUND')
    expectInvalidInput(() => pq.updateKey(5, 'missing'), 'VALUE_NOT_FOUND')

    // The failed updateKey left the queue untouched.
    expect(pq.size).toBe(1)
    expect(pq.keyOf('a')).toBe(1)
  })

  it('updateKey bubbles an improved key to the root', () => {
    const pq = make([
      [5, 'a'],
      [1, 'b'],
      [3, 'c'],
    ])

    const better = effective(-100, 100) < 0 ? -100 : 100

    pq.updateKey(better, 'a')

    expect(pq.keyOf('a')).toBe(better)
    expect(pq.peek()).toBe('a')
    expect(pq.peekEntry()).toEqual([better, 'a'])
  })

  it('updateKey sinks a worsened key to the bottom', () => {
    const pq = make([
      [5, 'a'],
      [1, 'b'],
      [3, 'c'],
    ])

    const worse = effective(-100, 100) < 0 ? 100 : -100
    const rootValue = pq.peek()

    pq.updateKey(worse, rootValue)

    expect(pq.has(rootValue)).toBe(true)
    expect(pq.keyOf(rootValue)).toBe(worse)
    expect(pq.peek()).not.toBe(rootValue)

    const drained = drainEntries(pq)

    expect(drained[drained.length - 1][1]).toBe(rootValue)
  })

  it('a comparator-equal updateKey moves nothing and only replaces the stored key', () => {
    const pq = make([
      [5, 'a'],
      [1, 'b'],
      [3, 'c'],
    ])

    const before = [...getInternalState(pq).nodes]
    const sameKey = pq.keyOf('b')

    pq.updateKey(sameKey, 'b')

    // Identical internal array: no entry moved.
    expect(getInternalState(pq).nodes).toEqual(before)
    expect(pq.keyOf('b')).toBe(sameKey)
    expect(pq.size).toBe(3)
  })

  it('rejects a duplicate value on push and in initial entries, and a popped value is reusable', () => {
    expectInvalidInput(
      () =>
        make([
          [1, 'x'],
          [2, 'x'],
        ]),
      'DUPLICATE_VALUE',
    )

    const pq = make()

    pq.push(1, 'x')

    expect(pq.has('x')).toBe(true)
    expectInvalidInput(() => pq.push(2, 'x'), 'DUPLICATE_VALUE')

    // The rejected push left the queue untouched.
    expect(pq.size).toBe(1)
    expect(pq.keyOf('x')).toBe(1)

    expect(pq.pop()).toBe('x')
    expect(pq.has('x')).toBe(false)

    // A popped value may be pushed again.
    pq.push(2, 'x')

    expect(pq.has('x')).toBe(true)
    expect(pq.keyOf('x')).toBe(2)
    expect(pq.size).toBe(1)
  })

  it('allows duplicate keys with unspecified tie order', () => {
    const pq = make([
      [1, 'a'],
      [1, 'b'],
      [0, 'c'],
    ])

    expect(pq.size).toBe(3)
    expect(pq.has('a')).toBe(true)
    expect(pq.has('b')).toBe(true)

    const drained = drainEntries(pq)

    // Every entry drains exactly once (the multiset is preserved)...
    expect(drained.map(([, value]) => value).toSorted()).toEqual(['a', 'b', 'c'])

    // ...the unique key 0 sits at one end of the drain — first for min
    // kinds, last for max kinds — and the two key-1 entries occupy the other
    // two positions in either order.
    const cPosition = drained.findIndex(([, value]) => value === 'c')

    expect(cPosition === 0 || cPosition === 2).toBe(true)
    expect(drained[cPosition]?.[0]).toBe(0)

    const tied = drained.filter(([, value]) => value !== 'c').map(([key]) => key)

    expect(tied).toEqual([1, 1])
  })

  it('orders NaN keys as the original greatest: last for min kinds, first for max kinds', () => {
    const pq = make([
      [3, 'a'],
      [Number.NaN, 'b'],
      [1, 'c'],
    ])

    const drained = drainEntries(pq).map(([key]) => key)

    // NaN is greatest under numberOrder, so it drains last for min kinds
    // and first for max kinds. Normalized comparison: `NaN !== NaN`, so it
    // is mapped to a sentinel before array equality.
    const expected = effective(1, 3) < 0 ? [1, 3, Number.NaN] : [Number.NaN, 3, 1]

    expect(drained.map(nanToSentinel)).toEqual(expected.map(nanToSentinel))
  })

  it('treats 0 and -0 as equal keys, not duplicate values', () => {
    const pq = make([
      [0, 'a'],
      [-0, 'b'],
    ])

    expect(pq.size).toBe(2)
    expect(numberOrder(pq.keyOf('a'), pq.keyOf('b'))).toBe(0)

    const drained = drainEntries(pq).toSorted((left, right) => left[1].localeCompare(right[1]))

    expect(drained).toEqual([
      [0, 'a'],
      [-0, 'b'],
    ])
  })

  it('pop removes the value from has while size tracks mixed operations', () => {
    const pq = make()

    pq.push(2, 'a')
    pq.push(1, 'b')

    expect(pq.size).toBe(2)

    const first = pq.pop()

    expect(pq.has(first)).toBe(false)
    expect(pq.size).toBe(1)

    pq.push(0, 'c')

    expect(pq.size).toBe(2)

    pq.pop()
    pq.pop()

    expect(pq.size).toBe(0)
  })

  it('orders string keys under stringOrder', () => {
    const pq = minPriorityQueue(stringOrder, [
      ['b', 'x'],
      ['a', 'y'],
    ])

    expect(drainEntries(pq)).toEqual([
      ['a', 'y'],
      ['b', 'x'],
    ])
  })

  it('keeps the invariant and the value-index overlay consistent across a seeded random walk', () => {
    const rng = splitmix32(20260818)
    const pq = make()
    const mirror = new Map<string, number>()
    const values = ['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7']

    for (let step = 0; step < 300; step += 1) {
      const roll = rng()
      const pushCandidates = values.filter((candidate) => !mirror.has(candidate))

      let poppedKey: number | undefined
      let bestKey: number | undefined
      let updatedValue: string | undefined
      let updatedKey: number | undefined

      if (roll < 0.5 && pushCandidates.length > 0) {
        const value = pushCandidates[Math.floor(rng() * pushCandidates.length)]
        const key = Math.floor(rng() * 50)

        pq.push(key, value)
        mirror.set(value, key)
      } else if (roll < 0.8 && mirror.size > 0) {
        // Tie-tolerant: several values can share the best key, and which one
        // `pop` returns is unspecified, so the assertion compares KEYS and
        // the mirror deletes whichever value actually left.
        bestKey = bestEntry(mirror, effective)[1]

        const entry = pq.popEntry()

        poppedKey = entry[0]
        mirror.delete(entry[1])
      } else if (mirror.size > 0) {
        const present = [...mirror.keys()]
        const value = present[Math.floor(rng() * present.length)]
        const key = Math.floor(rng() * 60)

        pq.updateKey(key, value)
        mirror.set(value, key)
        updatedValue = value
        updatedKey = key
      }

      // Unconditional: both sides are `undefined` whenever the step was not
      // that operation.
      expect(poppedKey).toBe(bestKey)

      const keyOfUpdated = updatedValue === undefined ? undefined : pq.keyOf(updatedValue)

      expect(keyOfUpdated).toBe(updatedKey)
      expect(pq.size).toBe(mirror.size)
      assertPqConsistency(pq, effective)
    }

    // Everything ever pushed drains out, ordered by effective key.
    const drained = drainEntries(pq)

    expect(drained).toHaveLength(mirror.size)
    expect(drained.every((entry, index) => index === 0 || effective(drained[index - 1][0], entry[0]) <= 0)).toBe(true)
  })
})

describe('kind and arity', () => {
  it('records the discriminants the factories fixed', () => {
    expect(minPriorityQueue(numberOrder).kind).toBe('binary-priority-queue-min')
    expect(maxPriorityQueue(numberOrder).kind).toBe('binary-priority-queue-max')
    expect(minKPriorityQueue(4, numberOrder).kind).toBe('k-priority-queue-min')

    const kQueue = maxKPriorityQueue(6, numberOrder)

    expect(kQueue.kind).toBe('k-priority-queue-max')
    expect(kQueue.arity).toBe(6)
  })

  it.each([0, 1, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 2 ** 53])(
    'rejects arity %p with INVALID_ARITY',
    (arity) => {
      expectInvalidInput(() => minKPriorityQueue(arity, numberOrder), 'INVALID_ARITY')
      expectInvalidInput(() => maxKPriorityQueue(arity, numberOrder), 'INVALID_ARITY')
    },
  )

  it('rejects an invalid arity before consuming initial entries', () => {
    expectInvalidInput(() => minKPriorityQueue(1, numberOrder, [[1, 'a']]), 'INVALID_ARITY')
  })
})

describe('max priority queue key update', () => {
  it('raises a value to the root by increasing its key, then re-updating with the same key moves nothing', () => {
    const pq = maxPriorityQueue(numberOrder, [
      [5, 'a'],
      [1, 'b'],
      [3, 'c'],
    ])

    pq.updateKey(10, 'b')

    expect(pq.keyOf('b')).toBe(10)
    expect(pq.peek()).toBe('b')
    expect(pq.peekEntry()).toEqual([10, 'b'])

    const before = [...getInternalState(pq).nodes]

    pq.updateKey(10, 'b')

    expect(getInternalState(pq).nodes).toEqual(before)
    expect(pq.keyOf('b')).toBe(10)
    expect(pq.peek()).toBe('b')
  })
})

describe('comparator-equal updateKey is O(1)', () => {
  it('performs exactly one key comparison and adopts the new key object', () => {
    let comparisons = 0

    const countingOrder = makeOrder<{ readonly priority: number }>((self, that) => {
      comparisons += 1

      return self.priority < that.priority ? -1 : self.priority > that.priority ? 1 : 0
    })

    const pq = minPriorityQueue(countingOrder, [
      [{ priority: 1 }, 'a'],
      [{ priority: 2 }, 'b'],
      [{ priority: 3 }, 'c'],
      [{ priority: 4 }, 'd'],
    ])

    comparisons = 0

    // A distinct object comparing equal to the stored key: the entry object
    // is replaced, but no sift runs, so the only comparison is the old-vs-new
    // dispatch. The updated entry sits at an internal node with children, so
    // a wrongly-run siftDown would burn comparisons here.
    const replacement = { priority: 2 }

    pq.updateKey(replacement, 'b')

    expect(comparisons).toBe(1)
    expect(pq.keyOf('b')).toBe(replacement)

    const drained = drainEntries(pq).map(([, value]) => value)

    expect(drained).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('value identity', () => {
  it('distinguishes object values by reference, not structure', () => {
    const first = { id: 1 }
    const second = { id: 1 }

    const pq = minPriorityQueue<number, { readonly id: number }>(numberOrder, [
      [2, first],
      [1, second],
    ])

    expect(pq.size).toBe(2)
    expect(pq.has(first)).toBe(true)
    expect(pq.has(second)).toBe(true)
    expectInvalidInput(() => pq.push(3, first), 'DUPLICATE_VALUE')

    // second has the better key, so it drains first.
    expect(pq.pop()).toBe(second)
    expect(pq.pop()).toBe(first)
  })

  it('accepts undefined as a value with SameValueZero semantics', () => {
    const pq = minPriorityQueue<number, string | undefined>(numberOrder, [
      [3, 'a'],
      [1, undefined],
      [2, 'b'],
    ])

    expect(pq.has(undefined)).toBe(true)

    const drained = drainEntries(pq)

    expect(drained[0]).toEqual([1, undefined])
    expect(pq.has(undefined)).toBe(false)

    // Reusable after the pop.
    pq.push(9, undefined)

    expect(pq.has(undefined)).toBe(true)
    expect(pq.pop()).toBe(undefined)
  })

  it('accepts NaN as a value: the overlay finds it, the drain returns it', () => {
    const pq = minPriorityQueue<number, number>(numberOrder, [
      [1, 0],
      [2, Number.NaN],
    ])

    expect(pq.has(Number.NaN)).toBe(true)
    expect(pq.pop()).toBe(0)
    expect(pq.pop()).toBe(Number.NaN)
    expect(pq.has(Number.NaN)).toBe(false)
  })

  it('keeps package errors when a value cannot be stringified', () => {
    const hostile = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }
    const missing = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }

    expectInvalidInput(
      () =>
        minPriorityQueue(numberOrder, [
          [1, hostile],
          [2, hostile],
        ]),
      'DUPLICATE_VALUE',
    )

    const pq = minPriorityQueue(numberOrder, [[1, hostile]])

    expectInvalidInput(() => pq.push(2, hostile), 'DUPLICATE_VALUE')
    expectInvalidInput(() => pq.updateKey(2, missing), 'VALUE_NOT_FOUND')
    expectInvalidInput(() => pq.keyOf(missing), 'VALUE_NOT_FOUND')
  })
})

describe('internal state bridge and restore path', () => {
  it('exposes the entry array through getInternalState', () => {
    const pq = minPriorityQueue(numberOrder, MINHEAP_ENTRIES)
    const state = getInternalState(pq)

    expect(state.nodes).toHaveLength(7)
    expect(pq.size).toBe(state.nodes.length)
  })

  it('throws FOREIGN_STRUCTURE for an object this package did not produce', () => {
    const foreign = { kind: 'binary-priority-queue-min' } as unknown as PriorityQueue<number, string>

    expectInvalidInput(() => getInternalState(foreign), 'FOREIGN_STRUCTURE')
  })

  it('restoreBinaryPriorityQueue adopts a validated layout without reheapifying', () => {
    // Ascending keys left to right: a valid min-heap layout (every parent
    // precedes every child), adopted exactly rather than rearranged.
    const entries: PQEntry<number, string>[] = MIN_DRAIN.map(([key, value]) => ({ key, value }))

    const pq = restoreBinaryPriorityQueue('binary-priority-queue-min', numberOrder, entries)

    expect(pq.kind).toBe('binary-priority-queue-min')
    expect(pq.size).toBe(7)
    expect(getInternalState(pq).nodes).toBe(entries)
    expect(pq.has('m')).toBe(true)
    expect(pq.keyOf('m')).toBe(5)
    expect(drainEntries(pq)).toEqual(MIN_DRAIN)
  })

  it('restoreKPriorityQueue adopts the layout, rebuilds the overlay, and validates arity', () => {
    // Descending keys: a valid k-ary max layout for any k >= 2.
    const entries: PQEntry<number, string>[] = [...MIN_DRAIN].toReversed().map(([key, value]) => ({ key, value }))

    const pq = restoreKPriorityQueue('k-priority-queue-max', 3, numberOrder, entries)

    expect(pq.kind).toBe('k-priority-queue-max')
    expect(pq.arity).toBe(3)
    expect(pq.size).toBe(7)
    expect(getInternalState(pq).nodes).toBe(entries)

    const drained = drainEntries(pq).map(([key]) => key)

    expect(drained).toEqual([6, 5, 4, 3, 2, 1, 0])

    expectInvalidInput(() => restoreKPriorityQueue('k-priority-queue-min', 1, numberOrder, []), 'INVALID_ARITY')
  })
})
