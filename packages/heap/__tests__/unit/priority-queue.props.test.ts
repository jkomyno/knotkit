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
} from '../../src'
import { describe, expect, expectTypeOf, it, test } from 'bun:test'
import { captureError, drainEntries, isNondecreasing, pqFactories } from './helpers/harness'
import {
  type ReferenceEntry,
  type ReferencePriorityQueue,
  referencePriorityQueue,
  samePairMultiset,
} from './helpers/pq-model'

const keyArb = fc.integer({ min: 0, max: 24 })

const VALUE_POOL_SIZE = 24

const valueArb = fc.integer({ min: 0, max: VALUE_POOL_SIZE - 1 }).map((index) => `v${index}`)

const differenceOrder: Order<number> = (self, that) => self - that

function modelPairs(entries: readonly ReferenceEntry<number, string>[]): Array<readonly [number, string]> {
  return entries.map((entry) => [entry.key, entry.value])
}

describe.each(pqFactories)('%s', (_name, make, effective) => {
  const keysArb = fc.array(keyArb, { minLength: 1, maxLength: 64 })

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

type Model = ReferencePriorityQueue<number, string>

type Real = PriorityQueue<number, string>

const invariant = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`Priority queue diverged from the model: ${message}`)
  }
}

function expectCode(error: unknown, code: string, what: string): void {
  invariant(error instanceof HeapInvalidInputError && error.code === code, `${what} threw ${String(error)}`)
}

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

const deleteCommand = (value: string): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    invariant(real.delete(value) === model.delete(value), `delete(${value}) disagrees with the model`)
    invariant(!real.has(value), `delete(${value}) left the value resident`)
    syncSizes(real, model, `delete(${value})`)
  },
  toString: () => `delete(${value})`,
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

function pqCommandsArb(effective: Order<number>) {
  return fc.commands<Model, Real>(
    [
      fc.tuple(keyArb, valueArb).map(([key, value]) => pushCommand(key, value)),
      fc.tuple(keyArb, valueArb).map(([key, value]) => pushExistingCommand(key, value)),
      fc.constant(popCommand(effective)),
      valueArb.map((value) => deleteCommand(value)),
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
    expectTypeOf<BinaryPriorityQueue<string, Dog>>().not.toExtend<PriorityQueue<string, Animal>>()
    expectTypeOf<KPriorityQueue<string, Dog>>().not.toExtend<PriorityQueue<string, Animal>>()
  })
})
