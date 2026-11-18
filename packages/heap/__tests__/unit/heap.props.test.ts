import fc from 'fast-check'
import {
  type BinaryHeap,
  type Heap,
  type KHeap,
  type Order,
  HeapInvalidInputError,
  maxBinaryHeap,
  maxKHeap,
  minBinaryHeap,
  minKHeap,
  numberOrder,
  stringOrder,
} from 'src'
import { expectTypeOf, test } from 'vitest'
import { captureError, drain, factories, isNondecreasing } from './helpers/harness'
import { type ReferenceHeap, referenceHeap, sameMultiset } from './helpers/model'

/**
 * Small integer domain: narrow enough that duplicates occur in
 * practically every generated array, wide enough that orderings vary.
 */
const valueArb = fc.integer({ min: 0, max: 24 })

const valuesArb = fc.array(valueArb, { maxLength: 64 })

/** Narrower domain, so duplicates dominate and exercise multiset behavior under ties. */
const duplicateHeavyArb = fc.array(fc.integer({ min: 0, max: 6 }), { minLength: 1, maxLength: 64 })

const differenceOrder: Order<number> = (self, that) => self - that

describe.each(factories)('%s', (_name, make, effective) => {
  /**
   * Assert, tie-tolerantly, that a structure built from `values` drains as
   * the sorted oracle: nondecreasing under the factory's effective order and
   * multiset-equivalent to the input — never exact sequence equality, since
   * ties are deliberately unstable. Registered for both the general and the
   * duplicate-heavy domains.
   */
  const drainMatchesOracle = (inputArb: fc.Arbitrary<readonly number[]>): void => {
    test('drains as the sorted oracle, ties tolerated', () => {
      fc.assert(
        fc.property(inputArb, (values) => {
          const real = make(values)
          const model = referenceHeap(effective)

          for (const value of values) {
            model.push(value)
          }

          const drained = drain(real)

          return (
            drained.length === values.length &&
            isNondecreasing(drained, effective) &&
            sameMultiset(drained, values, effective) &&
            real.size === 0
          )
        }),
      )
    })
  }

  drainMatchesOracle(valuesArb)
  drainMatchesOracle(duplicateHeavyArb)

  /**
   * Interleaved pushes and pops stay in lockstep with the model: every pop
   * returns the model's extreme at that moment, size agrees after every
   * operation, the final drain is nondecreasing, and the complete extraction
   * history (interleaved pops plus final drain) is exactly the multiset of
   * everything pushed. The interleaved prefix alone is *not* claimed
   * monotone — a later push can legitimately undercut an earlier pop.
   */
  const opArb = fc.array(
    fc.oneof(
      valueArb.map((value) => ({ op: 'push' as const, value })),
      fc.constant({ op: 'pop' as const }),
    ),
    { maxLength: 128 },
  )

  test('agrees with the reference model under interleaved operations', () => {
    fc.assert(
      fc.property(opArb, (ops) => {
        const real = make()
        const model = referenceHeap(effective)
        const popped: number[] = []
        const expected: number[] = []
        const pushed: number[] = []

        for (const op of ops) {
          if (op.op === 'push') {
            real.push(op.value)
            model.push(op.value)
            pushed.push(op.value)
          } else if (model.size > 0) {
            // A pop on an empty structure is not silently skipped: the command
            // property below asserts it throws EMPTY. Here it would invalidate
            // the lockstep, so the generator's pop requests are only honored
            // while the model holds elements.
            popped.push(real.pop())
            expected.push(model.pop())
          }

          if (real.size !== model.size) {
            return false
          }
        }

        const finalDrain = drain(real)
        const expectedDrain = model.drain()

        return (
          popped.every((value, index) => value === expected[index]) &&
          popped.length === expected.length &&
          isNondecreasing(finalDrain, effective) &&
          sameMultiset([...popped, ...finalDrain], pushed, effective) &&
          sameMultiset(finalDrain, expectedDrain, effective) &&
          real.size === 0 &&
          model.size === 0
        )
      }),
    )
  })
})

describe('magnitude-returning comparators', () => {
  it.each([
    ['binary min', () => minBinaryHeap(differenceOrder, [30, 1, 50, 20])],
    ['binary max', () => maxBinaryHeap(differenceOrder, [30, 1, 50, 20])],
    ['k-ary min', () => minKHeap(4, differenceOrder, [30, 1, 50, 20])],
    ['k-ary max', () => maxKHeap(4, differenceOrder, [30, 1, 50, 20])],
  ] as const)('orders a %s heap by comparator sign', (_name, make) => {
    const heap = make()
    const expected = heap.kind.endsWith('min') ? [1, 20, 30, 50] : [50, 30, 20, 1]

    expect(drain(heap)).toEqual(expected)
  })
})

type Model = ReferenceHeap<number>
type Real = Heap<number>

/**
 * Command invariants run outside a test block, so they report failures by
 * throwing rather than through `expect`. `fc.modelRun` surfaces the throw
 * together with the command sequence that produced it.
 */
const invariant = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`Heap diverged from the model: ${message}`)
  }
}

const pushCommand = (value: number): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    real.push(value)
    model.push(value)

    invariant(real.size === model.size, `push(${value}) left size ${real.size} vs ${model.size}`)
    invariant(real.size === 0 || real.peek() === model.peek(), `peek() after push(${value})`)
  },
  toString: () => `push(${value})`,
})

const popCommand = (): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const expected = model.pop()
    const popped = real.pop()

    invariant(popped === expected, `pop() returned ${popped}, model says ${expected}`)
    invariant(real.size === model.size, `pop() left size ${real.size} vs ${model.size}`)
  },
  toString: () => 'pop()',
})

const replaceRootCommand = (value: number): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    if (model.size === 0) {
      expect(captureError(() => real.replaceRoot(value))).toMatchObject({ code: 'EMPTY' })
    } else {
      expect(real.replaceRoot(value)).toBe(model.pop())
      model.push(value)
      expect(real.peek()).toBe(model.peek())
    }
    expect(real.size).toBe(model.size)
  },
  toString: () => `replaceRoot(${value})`,
})

const peekCommand = (): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const seen = real.peek()

    invariant(seen === model.peek(), `peek() returned ${seen}, model says ${model.peek()}`)
    invariant(real.size === model.size, `peek() changed size to ${real.size}`)
  },
  toString: () => 'peek()',
})

/**
 * The invalid commands: on an empty structure, `pop` and `peek` must throw
 * `HeapInvalidInputError` carrying exactly `EMPTY`, and the throw must leave
 * size untouched. These run only while the model is empty — sequences start
 * empty, so the first command position exercises them whenever the
 * generator places one there.
 */
const popOnEmptyCommand = (): fc.Command<Model, Real> => ({
  check: (model) => model.size === 0,
  run: (_model, real) => {
    const error = captureError(() => real.pop())

    invariant(error instanceof HeapInvalidInputError && error.code === 'EMPTY', `pop() on empty threw ${String(error)}`)
    invariant(real.size === 0, `a rejected pop left size ${real.size}`)
  },
  toString: () => 'pop() on empty',
})

const peekOnEmptyCommand = (): fc.Command<Model, Real> => ({
  check: (model) => model.size === 0,
  run: (_model, real) => {
    const error = captureError(() => real.peek())

    invariant(
      error instanceof HeapInvalidInputError && error.code === 'EMPTY',
      `peek() on empty threw ${String(error)}`,
    )
    invariant(real.size === 0, `a rejected peek left size ${real.size}`)
  },
  toString: () => 'peek() on empty',
})

const commandsArb = fc.commands<Model, Real>(
  [
    valueArb.map(pushCommand),
    valueArb.map(replaceRootCommand),
    fc.constant(popCommand()),
    fc.constant(peekCommand()),
    fc.constant(popOnEmptyCommand()),
    fc.constant(peekOnEmptyCommand()),
  ],
  { size: '+1' },
)

describe.each(factories)('%s command sequences', (_name, make, effective) => {
  test('follow the reference model', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        fc.modelRun(() => ({ model: referenceHeap(effective), real: make() }), commands)
      }),
    )
  })
})

describe('type surface', () => {
  class Animal {
    readonly name = 'animal'
  }

  class Dog extends Animal {
    readonly breed = 'labrador'
  }

  it('infers the element type from the order argument', () => {
    expectTypeOf(minBinaryHeap(numberOrder, [1, 2])).toEqualTypeOf<BinaryHeap<number>>()
    expectTypeOf(maxKHeap(4, stringOrder)).toEqualTypeOf<KHeap<string>>()
  })

  it('accepts every variant as the Heap union', () => {
    expectTypeOf(minBinaryHeap(numberOrder)).toExtend<Heap<number>>()
    expectTypeOf(maxBinaryHeap(numberOrder)).toExtend<Heap<number>>()
    expectTypeOf(minKHeap(4, numberOrder)).toExtend<Heap<number>>()
    expectTypeOf(maxKHeap(4, numberOrder)).toExtend<Heap<number>>()
  })

  it('rejects unsound widening of each layout', () => {
    expectTypeOf<BinaryHeap<Dog>>().not.toExtend<BinaryHeap<Animal>>()
    expectTypeOf<KHeap<Dog>>().not.toExtend<KHeap<Animal>>()
  })

  it('rejects unsound widening through the Heap union', () => {
    // Method-syntax parameters compare bivariantly, which would let this
    // widening slip through the union's apparent members; `push` is declared
    // in property syntax precisely so `strictFunctionTypes` keeps the
    // parameter contravariant and this rejection holds.
    expectTypeOf<BinaryHeap<Dog>>().not.toExtend<Heap<Animal>>()
    expectTypeOf<KHeap<Dog>>().not.toExtend<Heap<Animal>>()
  })
})
