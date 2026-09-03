import fc from 'fast-check'
import { type SnapshotSet, deserializeSnapshotSetJson, serializeSnapshotSetJson, snapshotSet } from 'src'
import { expectTypeOf, test } from 'vitest'
import { type ReferenceSnapshotSet, referenceSnapshotSet } from './helpers/model'

/** Values small enough that generated operation sequences produce meaningful overlap. */
const valueArb = fc.integer({ min: 0, max: 16 })

type Operation = { kind: 'add' | 'delete'; value: number }

const operationArb: fc.Arbitrary<Operation> = fc.record({
  kind: fc.constantFrom<'add' | 'delete'>('add', 'delete'),
  value: valueArb,
})

const operationsArb = fc.array(operationArb, { maxLength: 64 })

/** Domain queried exhaustively for `hasAt`/`has` comparisons. */
const domain = Array.from({ length: 17 }, (_, value) => value)

type SetOperation = Operation | { kind: 'snapshot' }

const setOperationArb: fc.Arbitrary<SetOperation> = fc.oneof(operationArb, fc.constant({ kind: 'snapshot' as const }))

const setOperationsArb = fc.array(setOperationArb, { maxLength: 48 })

function applySetOperation(set: ReturnType<typeof snapshotSet<number>>, operation: SetOperation): number | undefined {
  if (operation.kind === 'snapshot') {
    return set.createSnapshot()
  }

  if (operation.kind === 'add') {
    set.add(operation.value)
  } else {
    set.delete(operation.value)
  }

  return undefined
}

describe('agrees with the reference model', () => {
  test('for size, has, and values() after a generated sequence', () => {
    fc.assert(
      fc.property(operationsArb, (operations) => {
        const set = snapshotSet<number>()
        const model = referenceSnapshotSet<number>()

        const returnsAgree = operations.every((operation) => {
          const real = operation.kind === 'add' ? set.add(operation.value) : set.delete(operation.value)
          const expected = operation.kind === 'add' ? model.add(operation.value) : model.delete(operation.value)

          return real === expected
        })

        const hasAgrees = Array.from({ length: 17 }, (_, value) => value).every(
          (value) => set.has(value) === model.has(value),
        )

        return (
          returnsAgree &&
          set.size === model.size &&
          hasAgrees &&
          JSON.stringify([...set.values()]) === JSON.stringify(model.values())
        )
      }),
    )
  })

  test('for a set pre-populated from an iterable, including duplicates', () => {
    fc.assert(
      fc.property(fc.array(valueArb, { maxLength: 32 }), (values) => {
        const set = snapshotSet(values)
        const model = referenceSnapshotSet(values)

        return set.size === model.size && JSON.stringify([...set.values()]) === JSON.stringify(model.values())
      }),
    )
  })
})

describe('size tracks toggle-history parity', () => {
  test('equals the count of values whose effective-mutation count is odd', () => {
    fc.assert(
      fc.property(operationsArb, (operations) => {
        const set = snapshotSet<number>()
        // Independent bookkeeping: count effective (non-no-op) toggles per value,
        // exactly mirroring the alternation rule, without touching the
        // implementation's internals.
        const toggles = new Map<number, number>()

        const changesAgree = operations.every((operation) => {
          const before = toggles.get(operation.value) ?? 0
          const wasPresent = before % 2 === 1

          if (operation.kind === 'add') {
            const changed = set.add(operation.value)

            if (!wasPresent) {
              toggles.set(operation.value, before + 1)
            }

            return changed === !wasPresent
          }

          const changed = set.delete(operation.value)

          if (wasPresent) {
            toggles.set(operation.value, before + 1)
          }

          return changed === wasPresent
        })

        const expectedSize = [...toggles.values()].filter((count) => count % 2 === 1).length

        return changesAgree && set.size === expectedSize
      }),
    )
  })
})

describe('snapshots are immune to later mutation', () => {
  test('every hasAt/valuesAt answer recorded before a further mutation sequence still holds after it', () => {
    fc.assert(
      fc.property(setOperationsArb, operationsArb, (initialOps, laterOps) => {
        const set = snapshotSet<number>()
        const mintedIds: number[] = []

        for (const operation of initialOps) {
          const id = applySetOperation(set, operation)

          if (id !== undefined) {
            mintedIds.push(id)
          }
        }

        const recorded = mintedIds.map((id) => ({
          id,
          hasAt: domain.map((value) => set.hasAt(id, value)),
          valuesAt: [...set.valuesAt(id)],
        }))

        for (const operation of laterOps) {
          if (operation.kind === 'add') {
            set.add(operation.value)
          } else {
            set.delete(operation.value)
          }
        }

        return recorded.every(
          (entry) =>
            JSON.stringify(entry.hasAt) === JSON.stringify(domain.map((value) => set.hasAt(entry.id, value))) &&
            JSON.stringify(entry.valuesAt) === JSON.stringify([...set.valuesAt(entry.id)]),
        )
      }),
    )
  })
})

describe('snapshot reads agree with the reference model', () => {
  test('hasAt(id, value) agrees with the full-copy oracle for every minted id and every value', () => {
    fc.assert(
      fc.property(setOperationsArb, (operations) => {
        const set = snapshotSet<number>()
        const model = referenceSnapshotSet<number>()
        const idPairs: Array<{ setId: number; modelId: number }> = []

        for (const operation of operations) {
          if (operation.kind === 'snapshot') {
            idPairs.push({ setId: set.createSnapshot(), modelId: model.createSnapshot() })
          } else if (operation.kind === 'add') {
            set.add(operation.value)
            model.add(operation.value)
          } else {
            set.delete(operation.value)
            model.delete(operation.value)
          }
        }

        return idPairs.every(({ setId, modelId }) =>
          domain.every((value) => set.hasAt(setId, value) === model.hasAt(modelId, value)),
        )
      }),
    )
  })

  test('for the most recently minted id with no intervening mutation, hasAt and valuesAt match current state', () => {
    fc.assert(
      fc.property(operationsArb, (operations) => {
        const set = snapshotSet<number>()

        for (const operation of operations) {
          if (operation.kind === 'add') {
            set.add(operation.value)
          } else {
            set.delete(operation.value)
          }
        }

        const id = set.createSnapshot()

        const hasAtAgrees = domain.every((value) => set.hasAt(id, value) === set.has(value))
        const valuesAgree = JSON.stringify([...set.valuesAt(id)]) === JSON.stringify([...set.values()])

        return hasAtAgrees && valuesAgree
      }),
    )
  })
})

describe('minted snapshot ids', () => {
  test('are strictly increasing across a generated sequence', () => {
    fc.assert(
      fc.property(setOperationsArb, (operations) => {
        const set = snapshotSet<number>()
        const mintedIds: number[] = []

        for (const operation of operations) {
          const id = applySetOperation(set, operation)

          if (id !== undefined) {
            mintedIds.push(id)
          }
        }

        return mintedIds.every((id, index) => index === 0 || id > mintedIds[index - 1])
      }),
    )
  })
})

describe('serialization round trip', () => {
  test('deserializeSnapshotSetJson(serializeSnapshotSetJson(set)) agrees with the original on size, has, values(), and every minted hasAt/valuesAt', () => {
    fc.assert(
      fc.property(setOperationsArb, (operations) => {
        const set = snapshotSet<number>()
        const mintedIds: number[] = []

        for (const operation of operations) {
          const id = applySetOperation(set, operation)

          if (id !== undefined) {
            mintedIds.push(id)
          }
        }

        const restored = deserializeSnapshotSetJson(serializeSnapshotSetJson(set))

        const sizeAgrees = restored.size === set.size
        const hasAgrees = domain.every((value) => restored.has(value) === set.has(value))
        const valuesAgree = JSON.stringify([...restored.values()]) === JSON.stringify([...set.values()])

        const mintedAgree = mintedIds.every((id) => {
          const hasAtAgrees = domain.every((value) => restored.hasAt(id, value) === set.hasAt(id, value))
          const valuesAtAgree = JSON.stringify([...restored.valuesAt(id)]) === JSON.stringify([...set.valuesAt(id)])

          return hasAtAgrees && valuesAtAgree
        })

        return sizeAgrees && hasAgrees && valuesAgree && mintedAgree
      }),
    )
  })
})

type Model = ReferenceSnapshotSet<number>
type Real = SnapshotSet<number>

/**
 * `fc.Command` state, threaded through `fc.modelRun`'s "model" half: the
 * reference model itself, plus the id pairs minted by `createSnapshot()` commands
 * so later `hasAt`/`valuesAt` commands can pick a previously-minted pair. The
 * two id spaces are independent counters (see `helpers/model.ts`), so what is
 * stashed together is which pair of ids denotes the same instant, not the ids
 * themselves.
 */
type RunModel = {
  model: Model
  mintedRealIds: number[]
  mintedModelIds: number[]
}

/**
 * Command `run` methods execute outside a test block, so they report
 * failures by throwing rather than through `expect`. `modelRun` surfaces the
 * throw together with the command sequence that produced it.
 */
const invariant = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(`Snapshot set diverged from the model: ${message}`)
  }
}

/** Assert that `fn` throws, without using `expect` (see `invariant` above). */
const assertThrows = (fn: () => void, message: string): void => {
  let threw = false

  try {
    fn()
  } catch {
    threw = true
  }

  invariant(threw, message)
}

/** Turn a generated index into one of the id pairs minted so far. */
const pickMintedIndex = (model: RunModel, index: number): number => index % model.mintedRealIds.length

const addCommand = (value: number): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (model, real) => {
    const realResult = real.add(value)
    const modelResult = model.model.add(value)

    invariant(realResult === modelResult, `add(${value}) returned ${realResult}, expected ${modelResult}`)
    invariant(real.has(value), `has(${value}) is false immediately after add(${value})`)
    invariant(real.size === model.model.size, `size ${real.size} !== ${model.model.size} after add(${value})`)
  },
  toString: () => `add(${value})`,
})

const deleteCommand = (value: number): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (model, real) => {
    const realResult = real.delete(value)
    const modelResult = model.model.delete(value)

    invariant(realResult === modelResult, `delete(${value}) returned ${realResult}, expected ${modelResult}`)
    invariant(!real.has(value), `has(${value}) is true immediately after delete(${value})`)
    invariant(real.size === model.model.size, `size ${real.size} !== ${model.model.size} after delete(${value})`)
  },
  toString: () => `delete(${value})`,
})

const hasCommand = (value: number): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (model, real) => {
    invariant(real.has(value) === model.model.has(value), `has(${value}) diverged from the model`)
  },
  toString: () => `has(${value})`,
})

const valuesCommand = (): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (model, real) => {
    const realValues = [...real.values()]
    const modelValues = model.model.values()

    invariant(
      JSON.stringify(realValues) === JSON.stringify(modelValues),
      `values() diverged from the model: got ${JSON.stringify(realValues)}, expected ${JSON.stringify(modelValues)}`,
    )
  },
  toString: () => 'values()',
})

const snapshotCommand = (): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (model, real) => {
    const realId = real.createSnapshot()
    const modelId = model.model.createSnapshot()

    model.mintedRealIds.push(realId)
    model.mintedModelIds.push(modelId)
  },
  toString: () => 'createSnapshot()',
})

const hasAtCommand = (index: number, value: number): fc.Command<RunModel, Real> => ({
  check: (model) => model.mintedRealIds.length > 0,
  run: (model, real) => {
    const i = pickMintedIndex(model, index)
    const realId = model.mintedRealIds[i]
    const modelId = model.mintedModelIds[i]

    invariant(
      real.hasAt(realId, value) === model.model.hasAt(modelId, value),
      `hasAt(#${i}, ${value}) diverged from the model`,
    )
  },
  toString: () => `hasAt(#${index}, ${value})`,
})

const valuesAtCommand = (index: number): fc.Command<RunModel, Real> => ({
  check: (model) => model.mintedRealIds.length > 0,
  run: (model, real) => {
    const i = pickMintedIndex(model, index)
    const realId = model.mintedRealIds[i]
    const modelId = model.mintedModelIds[i]
    const realValues = [...real.valuesAt(realId)]
    const modelValues = model.model.valuesAt(modelId)

    invariant(
      JSON.stringify(realValues) === JSON.stringify(modelValues),
      `valuesAt(#${i}) diverged from the model: got ${JSON.stringify(realValues)}, expected ${JSON.stringify(modelValues)}`,
    )
  },
  toString: () => `valuesAt(#${index})`,
})

const unmintedHasAtCommand = (id: number, value: number): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (model, real) => {
    // Comfortably above any id a generated run of this size could mint.
    const unmintedId = 1_000_000 + id

    assertThrows(
      () => real.hasAt(unmintedId, value),
      `real.hasAt(${unmintedId}, ${value}) did not throw for an unminted id`,
    )
    assertThrows(
      () => model.model.hasAt(unmintedId, value),
      `model.hasAt(${unmintedId}, ${value}) did not throw for an unminted id`,
    )
  },
  toString: () => `hasAt(unminted #${id}, ${value})`,
})

const deserializeRoundTripCommand = (): fc.Command<RunModel, Real> => ({
  check: () => true,
  run: (_model, real) => {
    const restored = deserializeSnapshotSetJson(serializeSnapshotSetJson(real))

    invariant(restored.size === real.size, `restored size ${restored.size} !== ${real.size}`)

    const hasAgrees = domain.every((value) => restored.has(value) === real.has(value))
    invariant(hasAgrees, 'deserializeSnapshotSetJson(serializeSnapshotSetJson()) diverged from the original on has()')

    const restoredValues = [...restored.values()]
    const realValues = [...real.values()]
    invariant(
      JSON.stringify(restoredValues) === JSON.stringify(realValues),
      `deserializeSnapshotSetJson(serializeSnapshotSetJson()) diverged from the original on values(): got ${JSON.stringify(restoredValues)}, expected ${JSON.stringify(realValues)}`,
    )
  },
  toString: () => 'deserializeSnapshotSetJson(serializeSnapshotSetJson())',
})

const commandsArb = fc.commands<RunModel, Real>(
  [
    valueArb.map(addCommand),
    valueArb.map(deleteCommand),
    valueArb.map(hasCommand),
    fc.constant(valuesCommand()),
    fc.constant(snapshotCommand()),
    fc.tuple(fc.nat(), valueArb).map(([index, value]) => hasAtCommand(index, value)),
    fc.nat().map(valuesAtCommand),
    fc.tuple(fc.nat(), valueArb).map(([id, value]) => unmintedHasAtCommand(id, value)),
    fc.constant(deserializeRoundTripCommand()),
  ],
  { size: '+1' },
)

describe('command sequences', () => {
  test('follow the reference model', () => {
    fc.assert(
      fc.property(commandsArb, (commands) => {
        fc.modelRun(
          () => ({
            model: { model: referenceSnapshotSet<number>(), mintedRealIds: [], mintedModelIds: [] },
            real: snapshotSet<number>(),
          }),
          commands,
        )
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

  it('rejects unsound widening of mutable value types', () => {
    expectTypeOf<SnapshotSet<Dog>>().not.toExtend<SnapshotSet<Animal>>()
  })
})
