import { fc, test } from '@fast-check/vitest'
import { deserialize, serialize, snapshotSet } from 'src'
import { referenceSnapshotSet } from './helpers/model'

/** Values small enough that generated operation sequences produce meaningful overlap. */
const valueArb = fc.integer({ min: 0, max: 16 })

type Operation = { kind: 'add' | 'remove'; value: number }

const operationArb: fc.Arbitrary<Operation> = fc.record({
  kind: fc.constantFrom<'add' | 'remove'>('add', 'remove'),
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
    return set.snapshot()
  }

  if (operation.kind === 'add') {
    set.add(operation.value)
  } else {
    set.remove(operation.value)
  }

  return undefined
}

describe('agrees with the reference model', () => {
  test.prop([operationsArb])('for size, has, and values() after a generated sequence', (operations) => {
    const set = snapshotSet<number>()
    const model = referenceSnapshotSet<number>()

    const returnsAgree = operations.every((operation) => {
      const real = operation.kind === 'add' ? set.add(operation.value) : set.remove(operation.value)
      const expected = operation.kind === 'add' ? model.add(operation.value) : model.remove(operation.value)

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
  })

  test.prop([fc.array(valueArb, { maxLength: 32 })])(
    'for a set pre-populated from an iterable, including duplicates',
    (values) => {
      const set = snapshotSet(values)
      const model = referenceSnapshotSet(values)

      return set.size === model.size && JSON.stringify([...set.values()]) === JSON.stringify(model.values())
    },
  )
})

describe('size tracks toggle-history parity', () => {
  test.prop([operationsArb])('equals the count of values whose effective-mutation count is odd', (operations) => {
    const set = snapshotSet<number>()
    // Independent bookkeeping: count effective (non-no-op) toggles per value,
    // exactly mirroring KTD-1's alternation rule, without touching the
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

      const changed = set.remove(operation.value)

      if (wasPresent) {
        toggles.set(operation.value, before + 1)
      }

      return changed === wasPresent
    })

    const expectedSize = [...toggles.values()].filter((count) => count % 2 === 1).length

    return changesAgree && set.size === expectedSize
  })
})

describe('snapshots are immune to later mutation (R9)', () => {
  test.prop([setOperationsArb, operationsArb])(
    'every hasAt/valuesAt answer recorded before a further mutation sequence still holds after it',
    (initialOps, laterOps) => {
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
          set.remove(operation.value)
        }
      }

      return recorded.every(
        (entry) =>
          JSON.stringify(entry.hasAt) === JSON.stringify(domain.map((value) => set.hasAt(entry.id, value))) &&
          JSON.stringify(entry.valuesAt) === JSON.stringify([...set.valuesAt(entry.id)]),
      )
    },
  )
})

describe('snapshot reads agree with the reference model', () => {
  test.prop([setOperationsArb])(
    'hasAt(id, value) agrees with the full-copy oracle for every minted id and every value',
    (operations) => {
      const set = snapshotSet<number>()
      const model = referenceSnapshotSet<number>()
      const idPairs: Array<{ setId: number; modelId: number }> = []

      for (const operation of operations) {
        if (operation.kind === 'snapshot') {
          idPairs.push({ setId: set.snapshot(), modelId: model.snapshot() })
        } else if (operation.kind === 'add') {
          set.add(operation.value)
          model.add(operation.value)
        } else {
          set.remove(operation.value)
          model.remove(operation.value)
        }
      }

      return idPairs.every(({ setId, modelId }) =>
        domain.every((value) => set.hasAt(setId, value) === model.hasAt(modelId, value)),
      )
    },
  )

  test.prop([operationsArb])(
    'for the most recently minted id with no intervening mutation, hasAt and valuesAt match current state',
    (operations) => {
      const set = snapshotSet<number>()

      for (const operation of operations) {
        if (operation.kind === 'add') {
          set.add(operation.value)
        } else {
          set.remove(operation.value)
        }
      }

      const id = set.snapshot()

      const hasAtAgrees = domain.every((value) => set.hasAt(id, value) === set.has(value))
      const valuesAgree = JSON.stringify([...set.valuesAt(id)]) === JSON.stringify([...set.values()])

      return hasAtAgrees && valuesAgree
    },
  )
})

describe('minted snapshot ids', () => {
  test.prop([setOperationsArb])('are strictly increasing across a generated sequence', (operations) => {
    const set = snapshotSet<number>()
    const mintedIds: number[] = []

    for (const operation of operations) {
      const id = applySetOperation(set, operation)

      if (id !== undefined) {
        mintedIds.push(id)
      }
    }

    return mintedIds.every((id, index) => index === 0 || id > mintedIds[index - 1])
  })
})

describe('serialization round trip', () => {
  test.prop([setOperationsArb])(
    'deserialize(serialize(set)) agrees with the original on size, has, values(), and every minted hasAt/valuesAt',
    (operations) => {
      const set = snapshotSet<number>()
      const mintedIds: number[] = []

      for (const operation of operations) {
        const id = applySetOperation(set, operation)

        if (id !== undefined) {
          mintedIds.push(id)
        }
      }

      const restored = deserialize(serialize(set))

      const sizeAgrees = restored.size === set.size
      const hasAgrees = domain.every((value) => restored.has(value) === set.has(value))
      const valuesAgree = JSON.stringify([...restored.values()]) === JSON.stringify([...set.values()])

      const mintedAgree = mintedIds.every((id) => {
        const hasAtAgrees = domain.every((value) => restored.hasAt(id, value) === set.hasAt(id, value))
        const valuesAtAgree = JSON.stringify([...restored.valuesAt(id)]) === JSON.stringify([...set.valuesAt(id)])

        return hasAtAgrees && valuesAtAgree
      })

      return sizeAgrees && hasAgrees && valuesAgree && mintedAgree
    },
  )
})
