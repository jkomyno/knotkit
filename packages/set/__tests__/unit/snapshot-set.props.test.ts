import { fc, test } from '@fast-check/vitest'
import { snapshotSet } from 'src'
import { referenceSnapshotSet } from './helpers/model'

/** Values small enough that generated operation sequences produce meaningful overlap. */
const valueArb = fc.integer({ min: 0, max: 16 })

type Operation = { kind: 'add' | 'remove'; value: number }

const operationArb: fc.Arbitrary<Operation> = fc.record({
  kind: fc.constantFrom<'add' | 'remove'>('add', 'remove'),
  value: valueArb,
})

const operationsArb = fc.array(operationArb, { maxLength: 64 })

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
