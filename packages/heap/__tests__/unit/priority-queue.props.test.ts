import fc from 'fast-check'
import {
  type BinaryPriorityQueue,
  HeapInvalidInputError,
  type KPriorityQueue,
  maxKPriorityQueue,
  maxPriorityQueue,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
  type Order,
  type PriorityQueue,
  stringOrder,
} from 'src'
import { expectTypeOf, test } from 'vitest'
import { captureError, drainEntries, isNondecreasing, pqFactories } from './helpers/harness'
import {
  type ReferenceEntry,
  type ReferencePriorityQueue,
  referencePriorityQueue,
  samePairMultiset,
} from './helpers/pq-model'

/**
 * Key domain: small integers, narrow enough that duplicate keys occur in
 * practically every generated run, while remaining wide enough that
 * orderings vary.
 */
const keyArb = fc.integer({ min: 0, max: 24 })

/**
 * Values must be unique within a run, so
 * commands draw from fixed index-derived strings `v0`..`v23` and a push only
 * runs when its value is not currently resident. Collisions between commands
 * are the point — they generate the duplicate-push rejections and the
 * push-after-pop reuse the contract describes.
 */
const VALUE_POOL_SIZE = 24

const valueArb = fc.integer({ min: 0, max: VALUE_POOL_SIZE - 1 }).map((index) => `v${index}`)

const differenceOrder: Order<number> = (self, that) => self - that

/** Pair form of a model drain, for multiset comparison against the real one. */
function modelPairs(entries: readonly ReferenceEntry<number, string>[]): Array<readonly [number, string]> {
  return entries.map((entry) => [entry.key, entry.value])
}

describe.each(pqFactories)('%s', (_name, make, effective) => {
  /** Generated key lists, one entry per key with an index-derived unique value. */
  const keysArb = fc.array(keyArb, { minLength: 1, maxLength: 64 })

  /**
   * A queue built from generated entries drains as the sorted oracle:
   * nondecreasing keys under the effective order and multiset-equivalent
   * `[key, value]` pairs — never exact sequence equality, because entries
   * with comparator-equal keys extract in unspecified order. A
   * full drain against a freshly built model is safe to compare per value:
   * no partial extraction happened, so no tie was ever broken.
   */
  test('drains as the sorted oracle, ties tolerated', () => {
    fc.assert(
      fc.property(keysArb, (keys) => {
        const entries = keys.map((key, index) => [key, `v${index}`] as const)
        const real = make(entries)
        const model = referencePriorityQueue<number, string>(effective)

        for (const [key, value] of entries) {
          model.push(key, value)
        }

        const drained = drainEntries(real)

        return (
          drained.length === keys.length &&
          isNondecreasing(
            drained.map(([key]) => key),
            effective,
          ) &&
          samePairMultiset(drained, modelPairs(model.drain())) &&
          real.size === 0 &&
          model.size === 0
        )
      }),
    )
  })

  /**
   * A focused chain property: `updateKey` applied repeatedly to resident
   * values — better, worse, and comparator-equal keys all occur in the
   * domain — keeps `keyOf`, `size`, `has`, and the eventual drain identical
   * to the model's. This exercises the direction-dispatched
   * single-comparison path densely.
   */
  const updatesArb = fc.array(fc.tuple(fc.nat(), keyArb), { maxLength: 64 })

  test('updateKey chains keep the model and the queue consistent', () => {
    fc.assert(
      fc.property(keysArb, updatesArb, (keys, updates) => {
        const entries = keys.map((key, index) => [key, `v${index}`] as const)
        const real = make(entries)
        const model = referencePriorityQueue<number, string>(effective)

        for (const [key, value] of entries) {
          model.push(key, value)
        }

        for (const [index, key] of updates) {
          const value = `v${index % keys.length}`

          real.updateKey(key, value)
          model.updateKey(key, value)

          if (real.size !== model.size || real.keyOf(value) !== model.keyOf(value) || !real.has(value)) {
            return false
          }
        }

        const drained = drainEntries(real)

        return (
          isNondecreasing(
            drained.map(([key]) => key),
            effective,
          ) &&
          samePairMultiset(drained, modelPairs(model.drain())) &&
          real.size === 0
        )
      }),
    )
  })
})

describe('magnitude-returning comparators', () => {
  it.each([
    [
      'binary min',
      () =>
        minPriorityQueue(differenceOrder, [
          [30, 'a'],
          [1, 'b'],
          [50, 'c'],
          [20, 'd'],
        ]),
    ],
    [
      'binary max',
      () =>
        maxPriorityQueue(differenceOrder, [
          [30, 'a'],
          [1, 'b'],
          [50, 'c'],
          [20, 'd'],
        ]),
    ],
    [
      'k-ary min',
      () =>
        minKPriorityQueue(4, differenceOrder, [
          [30, 'a'],
          [1, 'b'],
          [50, 'c'],
          [20, 'd'],
        ]),
    ],
    [
      'k-ary max',
      () =>
        maxKPriorityQueue(4, differenceOrder, [
          [30, 'a'],
          [1, 'b'],
          [50, 'c'],
          [20, 'd'],
        ]),
    ],
  ] as const)('orders a %s priority queue by comparator sign', (_name, make) => {
    const queue = make()
    const expected = queue.kind.endsWith('min') ? [1, 20, 30, 50] : [50, 30, 20, 1]

    expect(drainEntries(queue).map(([key]) => key)).toEqual(expected)
  })
})

/**
 * The command model is the reference queue itself. Commands mirror every
 * real extraction through `removeExact`, so the model stays per-value
 * identical to the real structure and `has`, `keyOf`, and duplicate
 * rejection compare exactly. Duplicate keys make extraction a tie between
 * *different values*, and tie order is contractually unspecified — which is
 * why per-value lockstep is maintained by mirroring, never
 * by letting the model break its own ties.
 */
type Model = ReferencePriorityQueue<number, string>

type Real = PriorityQueue<number, string>

/**
 * Command invariants run outside a test block, so they report failures by
 * throwing rather than through `expect`. `fc.modelRun` surfaces the throw
 * together with the command sequence that produced it.
 */
const invariant = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`Priority queue diverged from the model: ${message}`)
  }
}

/** Assert `error` is a `HeapInvalidInputError` carrying exactly `code`. */
function expectCode(error: unknown, code: string, what: string): void {
  invariant(error instanceof HeapInvalidInputError && error.code === code, `${what} threw ${String(error)}`)
}

/** Assert the size agreement still holds after `after`. */
function syncSizes(real: Real, model: Model, after: string): void {
  invariant(real.size === model.size, `${after} left size ${real.size} vs model ${model.size}`)
}

const pushCommand = (key: number, value: string): fc.Command<Model, Real> => ({
  check: (model) => !model.has(value),
  run: (model, real) => {
    real.push(key, value)
    model.push(key, value)

    invariant(real.has(value), `push(${key}, ${value}) did not register the value`)
    invariant(real.keyOf(value) === key, `keyOf(${value}) after push returned ${String(real.keyOf(value))}`)
    syncSizes(real, model, `push(${key}, ${value})`)
  },
  toString: () => `push(${key}, ${value})`,
})

const pushExistingCommand = (key: number, value: string): fc.Command<Model, Real> => ({
  check: (model) => model.has(value),
  run: (model, real) => {
    const error = captureError(() => real.push(key, value))

    expectCode(error, 'DUPLICATE_VALUE', `push of the resident value ${value}`)
    syncSizes(real, model, 'rejected duplicate push')
  },
  toString: () => `pushExisting(${key}, ${value})`,
})

const popCommand = (effective: Order<number>): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const expectedExtremeKey = model.peekEntry().key
    const [realKey, realValue] = real.popEntry()

    invariant(
      effective(realKey, expectedExtremeKey) === 0,
      `popEntry() key ${realKey} is not order-equal to the model's extreme key ${expectedExtremeKey}`,
    )

    // Mirror the exact value the real structure chose after proving its key
    // is globally extreme. Under tied keys the value identity is deliberately
    // unspecified, while `removeExact` still proves it was resident and
    // carried the key the real queue returned.
    const removed = model.removeExact(realValue)

    invariant(
      effective(realKey, removed.key) === 0,
      `popEntry() key ${realKey} does not match resident value ${realValue}'s model key ${removed.key}`,
    )
    invariant(!real.has(realValue), `popEntry() left the extracted value ${realValue} resident`)
    syncSizes(real, model, 'popEntry()')
  },
  toString: () => 'popEntry()',
})

const popOnEmptyCommand = (): fc.Command<Model, Real> => ({
  check: (model) => model.size === 0,
  run: (model, real) => {
    expectCode(
      captureError(() => real.pop()),
      'EMPTY',
      'pop() on empty',
    )
    expectCode(
      captureError(() => real.popEntry()),
      'EMPTY',
      'popEntry() on empty',
    )
    syncSizes(real, model, 'rejected pop on empty')
  },
  toString: () => 'pop()/popEntry() on empty',
})

const peekEntryCommand = (effective: Order<number>): fc.Command<Model, Real> => ({
  check: (model) => model.size > 0,
  run: (model, real) => {
    const [realKey] = real.peekEntry()
    const peeked = model.peekEntry()

    invariant(
      effective(realKey, peeked.key) === 0,
      `peekEntry() key ${realKey} is not order-equal to the model's ${peeked.key}`,
    )
    syncSizes(real, model, 'peekEntry()')
  },
  toString: () => 'peekEntry()',
})

const updateKeyCommand = (key: number, value: string): fc.Command<Model, Real> => ({
  check: (model) => model.has(value),
  run: (model, real) => {
    real.updateKey(key, value)
    model.updateKey(key, value)

    invariant(real.keyOf(value) === key, `keyOf(${value}) after updateKey returned ${String(real.keyOf(value))}`)
    invariant(real.keyOf(value) === model.keyOf(value), `updateKey(${key}, ${value}) diverged from the model`)
    syncSizes(real, model, `updateKey(${key}, ${value})`)
  },
  toString: () => `updateKey(${key}, ${value})`,
})

const updateKeyAbsentCommand = (key: number, value: string): fc.Command<Model, Real> => ({
  check: (model) => !model.has(value),
  run: (model, real) => {
    const error = captureError(() => real.updateKey(key, value))

    expectCode(error, 'VALUE_NOT_FOUND', `updateKey of the absent value ${value}`)
    syncSizes(real, model, 'rejected updateKey of an absent value')
  },
  toString: () => `updateKeyAbsent(${key}, ${value})`,
})

const keyOfCommand = (value: string): fc.Command<Model, Real> => ({
  check: (model) => model.has(value),
  run: (model, real) => {
    const key = real.keyOf(value)

    invariant(key === model.keyOf(value), `keyOf(${value}) returned ${String(key)}, model disagrees`)
    syncSizes(real, model, 'keyOf()')
  },
  toString: () => `keyOf(${value})`,
})

const keyOfAbsentCommand = (value: string): fc.Command<Model, Real> => ({
  check: (model) => !model.has(value),
  run: (model, real) => {
    const error = captureError(() => real.keyOf(value))

    expectCode(error, 'VALUE_NOT_FOUND', `keyOf of the absent value ${value}`)
    syncSizes(real, model, 'rejected keyOf of an absent value')
  },
  toString: () => `keyOfAbsent(${value})`,
})

const hasCommand = (value: string): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    invariant(real.has(value) === model.has(value), `has(${value}) disagrees with the model`)
  },
  toString: () => `has(${value})`,
})

/**
 * The command generator for one factory row: its `pop`/`peek` commands close
 * over the row's effective order, because comparator-equal keys make value
 * identity unspecified — only key order-equality is assertable, and that
 * needs the row's direction.
 */
function pqCommandsArb(effective: Order<number>) {
  return fc.commands<Model, Real>(
    [
      fc.tuple(keyArb, valueArb).map(([key, value]) => pushCommand(key, value)),
      fc.tuple(keyArb, valueArb).map(([key, value]) => pushExistingCommand(key, value)),
      fc.constant(popCommand(effective)),
      fc.constant(popOnEmptyCommand()),
      fc.constant(peekEntryCommand(effective)),
      fc.tuple(keyArb, valueArb).map(([key, value]) => updateKeyCommand(key, value)),
      fc.tuple(keyArb, valueArb).map(([key, value]) => updateKeyAbsentCommand(key, value)),
      valueArb.map((value) => keyOfCommand(value)),
      valueArb.map((value) => keyOfAbsentCommand(value)),
      valueArb.map((value) => hasCommand(value)),
    ],
    { size: '+1' },
  )
}

describe.each(pqFactories)('%s command sequences', (_name, make, effective) => {
  const commandsArb = pqCommandsArb(effective)

  test('follow the reference model', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        const real = make()
        const model = referencePriorityQueue<number, string>(effective)

        fc.modelRun(() => ({ model, real }), commands)

        // The final drain must be nondecreasing under the row's effective order
        // and exactly multiset-equivalent to the model's contents — per-value
        // identical, because every extraction was mirrored. The interleaved
        // extraction prefix is *not* claimed monotone: a later push can
        // legitimately undercut an earlier pop's key.
        const drained = drainEntries(real)

        invariant(
          isNondecreasing(
            drained.map(([key]) => key),
            effective,
          ),
          'the final drain is not nondecreasing under the effective order',
        )
        invariant(
          samePairMultiset(drained, modelPairs(model.drain())),
          'the final drain is not the model pair multiset',
        )
        invariant(real.size === 0 && model.size === 0, 'the final drain left entries behind')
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

  it('infers the key and value types from the arguments', () => {
    expectTypeOf(minPriorityQueue(numberOrder, [[1, 'a']])).toEqualTypeOf<BinaryPriorityQueue<number, string>>()
    // Without entries there is no inference site for V, so it falls back to
    // `unknown` — the value type is then the caller's to pin.
    expectTypeOf(maxPriorityQueue(numberOrder)).toEqualTypeOf<BinaryPriorityQueue<number, unknown>>()
    expectTypeOf(minKPriorityQueue(4, numberOrder, [[1, 'a']])).toEqualTypeOf<KPriorityQueue<number, string>>()
    expectTypeOf(maxKPriorityQueue(4, stringOrder)).toEqualTypeOf<KPriorityQueue<string, unknown>>()
  })

  it('accepts every variant as the PriorityQueue union', () => {
    expectTypeOf(minPriorityQueue(numberOrder, [[1, 'a']])).toExtend<PriorityQueue<number, string>>()
    expectTypeOf(maxPriorityQueue(numberOrder, [[1, 'a']])).toExtend<PriorityQueue<number, string>>()
    expectTypeOf(minKPriorityQueue(4, numberOrder, [[1, 'a']])).toExtend<PriorityQueue<number, string>>()
    expectTypeOf(maxKPriorityQueue(4, numberOrder, [[1, 'a']])).toExtend<PriorityQueue<number, string>>()
  })

  it('rejects unsound widening of each layout', () => {
    expectTypeOf<BinaryPriorityQueue<string, Dog>>().not.toExtend<BinaryPriorityQueue<string, Animal>>()
    expectTypeOf<KPriorityQueue<string, Dog>>().not.toExtend<KPriorityQueue<string, Animal>>()
  })

  it('rejects unsound widening through the PriorityQueue union', () => {
    // The parameter-bearing members (`push`, `updateKey`, `keyOf`, `has`) are
    // declared in property syntax precisely so `strictFunctionTypes` keeps
    // their parameters contravariant and these rejections hold through the
    // union's apparent members.
    expectTypeOf<BinaryPriorityQueue<string, Dog>>().not.toExtend<PriorityQueue<string, Animal>>()
    expectTypeOf<KPriorityQueue<string, Dog>>().not.toExtend<PriorityQueue<string, Animal>>()
  })
})
