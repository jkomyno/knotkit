import { fc, test } from '@fast-check/vitest'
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
  reverseOrder,
  stringOrder,
} from 'src'
import { expectTypeOf } from 'vitest'
import { captureError } from './helpers/harness'
import {
  type ReferenceEntry,
  type ReferencePriorityQueue,
  referencePriorityQueue,
  samePairMultiset,
} from './helpers/pq-model'

/**
 * Key domain: small integers, narrow enough that duplicate keys occur in
 * practically every generated run (R13 allows them; R15 orders the queue by
 * key alone), wide enough that orderings vary.
 */
const keyArb = fc.integer({ min: 0, max: 24 })

/**
 * Value pool, per the plan: values must be unique within a run (R13), so
 * commands draw from fixed index-derived strings `v0`..`v23` and a push only
 * runs when its value is not currently resident. Collisions between commands
 * are the point — they generate the duplicate-push rejections and the
 * push-after-pop reuse the contract describes.
 */
const VALUE_POOL_SIZE = 24

const valueArb = fc.integer({ min: 0, max: VALUE_POOL_SIZE - 1 }).map((index) => `v${index}`)

/**
 * One priority-queue factory per row: both directions and both layouts,
 * mirroring the heap harness table. `make` constructs a
 * `PriorityQueue<number, string>` from optional initial entries — the k-ary
 * rows close over their arity. `effective` is the factory's *effective* key
 * order: the base order for min kinds, `reverseOrder` of it for max kinds.
 * Every monotonicity and key-equality assertion runs under `effective`, so
 * min and max rows run identical assertions and differ only in direction.
 */
type PqFactoryRow = readonly [
  name: string,
  make: (entries?: Iterable<readonly [number, string]>) => PriorityQueue<number, string>,
  effective: Order<number>,
]

const pqFactories: readonly PqFactoryRow[] = [
  ['minPriorityQueue', (entries) => minPriorityQueue(numberOrder, entries), numberOrder],
  ['maxPriorityQueue', (entries) => maxPriorityQueue(numberOrder, entries), reverseOrder(numberOrder)],
  ['minKPriorityQueue(4)', (entries) => minKPriorityQueue(4, numberOrder, entries), numberOrder],
  ['maxKPriorityQueue(4)', (entries) => maxKPriorityQueue(4, numberOrder, entries), reverseOrder(numberOrder)],
]

/** Whether `keys` never decreases front to back under `order`. */
function isNondecreasing(keys: readonly number[], order: Order<number>): boolean {
  return keys.every((key, index) => index === 0 || order(keys[index - 1], key) !== 1)
}

/** Drain `queue` via repeated `popEntry` until empty, preserving extraction order. */
function drainEntries(queue: PriorityQueue<number, string>): Array<readonly [number, string]> {
  const drained: Array<readonly [number, string]> = []

  while (!queue.isEmpty()) {
    const [key, value] = queue.popEntry()
    drained.push([key, value])
  }

  return drained
}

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
   * with comparator-equal keys extract in unspecified order (R13, R15). A
   * full drain against a freshly built model is safe to compare per value:
   * no partial extraction happened, so no tie was ever broken.
   */
  test.prop([keysArb])('drains as the sorted oracle, ties tolerated', (keys) => {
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
      real.isEmpty() &&
      model.isEmpty()
    )
  })

  /**
   * A focused chain property: `updateKey` applied repeatedly to resident
   * values — better, worse, and comparator-equal keys all occur in the
   * domain — keeps `keyOf`, `size`, `has`, and the eventual drain identical
   * to the model's. This densifies the command coverage for KTD6's
   * direction-dispatched single-comparison path.
   */
  const updatesArb = fc.array(fc.tuple(fc.nat(), keyArb), { maxLength: 64 })

  test.prop([keysArb, updatesArb])('updateKey chains keep the model and the queue consistent', (keys, updates) => {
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
      real.isEmpty()
    )
  })
})

/**
 * The command model is the reference queue itself. Commands mirror every
 * real extraction through `removeExact`, so the model stays per-value
 * identical to the real structure and `has`, `keyOf`, and duplicate
 * rejection compare exactly. Duplicate keys make extraction a tie between
 * *different values*, and tie order is contractually unspecified (R13,
 * R15) — which is why per-value lockstep is maintained by mirroring, never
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
  check: (model) => !model.isEmpty(),
  run: (model, real) => {
    const [realKey, realValue] = real.popEntry()

    // Mirror the exact value the real structure chose; under tied keys that
    // choice is the real's alone. The model still validates both halves:
    // `removeExact` throws unless the value was genuinely resident, and the
    // removed entry's key must be order-equal to the extreme the model's
    // sorted copy reports.
    const removed = model.removeExact(realValue)

    invariant(
      effective(realKey, removed.key) === 0,
      `popEntry() key ${realKey} is not order-equal to the model's ${removed.key}`,
    )
    invariant(!real.has(realValue), `popEntry() left the extracted value ${realValue} resident`)
    syncSizes(real, model, 'popEntry()')
  },
  toString: () => 'popEntry()',
})

const popOnEmptyCommand = (): fc.Command<Model, Real> => ({
  check: (model) => model.isEmpty(),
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
  check: (model) => !model.isEmpty(),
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

  test.prop([commandsArb])('follow the reference model', (commands) => {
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
    invariant(samePairMultiset(drained, modelPairs(model.drain())), 'the final drain is not the model pair multiset')
    invariant(real.isEmpty() && model.isEmpty(), 'the final drain left entries behind')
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

  it('rejects unsound widening of each layout (KTD8)', () => {
    expectTypeOf<BinaryPriorityQueue<string, Dog>>().not.toExtend<BinaryPriorityQueue<string, Animal>>()
    expectTypeOf<KPriorityQueue<string, Dog>>().not.toExtend<KPriorityQueue<string, Animal>>()
  })

  it('rejects unsound widening through the PriorityQueue union (KTD8)', () => {
    // The parameter-bearing members (`push`, `updateKey`, `keyOf`, `has`) are
    // declared in property syntax precisely so `strictFunctionTypes` keeps
    // their parameters contravariant and these rejections hold through the
    // union's apparent members.
    expectTypeOf<BinaryPriorityQueue<string, Dog>>().not.toExtend<PriorityQueue<string, Animal>>()
    expectTypeOf<KPriorityQueue<string, Dog>>().not.toExtend<PriorityQueue<string, Animal>>()
  })
})
