import fc from 'fast-check'
import { captureError, layoutRows } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { COMPACTION_KINDS, COMPACTION_PRESETS, LsmCompactionInvalidInputError, compactionStore } from 'src'

const layouts = layoutRows(COMPACTION_KINDS, COMPACTION_PRESETS)
const geometry = { fanout: 2, flushEntries: 1 }

describe('compactionStore', () => {
  it('rejects invalid geometry with a problem-scoped code', () => {
    const invalid = captureError(() => compactionStore(COMPACTION_PRESETS.leveled, { flushEntries: 1, fanout: 1 }))

    expect(invalid).toBeInstanceOf(LsmCompactionInvalidInputError)
    expect(invalid).toMatchObject({ code: 'INVALID_GEOMETRY', moduleName: '@knotkit/problem-lsm-compaction' })
  })

  it('retains a newer tombstone when an older value remains in another run', () => {
    const store = compactionStore(COMPACTION_PRESETS['size-tiered'], geometry)

    store.set(1, 7)
    expect(store.flush()).toBe(9)
    store.set(2, 8)
    expect(store.flush()).toBe(9)
    expect(store.compact()).toBe(18)
    expect(store.snapshot().levelRunSizes).toEqual([[], [2]])

    store.delete(1)
    expect(store.flush()).toBe(5)
    store.set(2, 9)
    expect(store.flush()).toBe(9)
    expect(store.compact()).toBe(14)
    expect(store.snapshot().levelRunSizes).toEqual([[], [2, 2]])
    expect(store.get(1)).toEqual({ value: undefined, runProbes: 1 })
    expect(store.scan(1, 3).entries).toEqual([[2, 9]])
    expect(store.compact()).toBe(14)
    expect(store.scan(1, 3).entries).toEqual([[2, 9]])
  })

  it('merges the destination in leveling and keeps it separate in tiering', () => {
    const runSizes = layouts.map(([, policy]) => {
      const store = compactionStore(policy, { flushEntries: 4, fanout: 2 })

      for (const key of [1, 2, 3, 4]) {
        store.set(key, key)
        store.flush()
        store.compact()
      }

      return store.snapshot().levelRunSizes
    })

    expect(runSizes).toEqual([
      [[], [2, 2]],
      [[], [4]],
      [[], [2, 2]],
    ])
  })

  it('rewrites only the destination file containing the update and keeps the adjacent file', () => {
    const store = compactionStore(COMPACTION_PRESETS['overlap-leveled'], { flushEntries: 4, fanout: 2 })

    for (const batch of [
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]) {
      for (const key of batch) {
        store.set(key, key)
      }

      store.flush()
    }

    expect(store.compact()).toBe(72)

    store.set(3, 30)
    store.flush()
    store.delete(4)
    store.flush()
    expect(store.compact()).toBe(32)
    expect(store.snapshot().levelKeyRanges).toEqual([
      [],
      [
        [5, 8],
        [1, 4],
      ],
    ])
    expect(store.scan(3, 7).entries).toEqual([
      [3, 30],
      [5, 5],
      [6, 6],
    ])
  })

  const keyArbitrary = fc.integer({ min: 0, max: 7 })
  const operation = fc.oneof(
    fc.tuple(fc.constant('set'), keyArbitrary, fc.nat(100)),
    fc.tuple(fc.constant('delete'), keyArbitrary),
    fc.tuple(fc.constant('flush')),
    fc.tuple(fc.constant('compact')),
  )

  it.each(layouts)('agrees with a reference map throughout generated %s histories', (_, policy) => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 5 }), fc.array(operation, { maxLength: 120 }), (fanout, history) => {
        const store = compactionStore(policy, { ...geometry, fanout })
        const reference = new Map<number, number>()

        for (const op of history) {
          switch (op[0]) {
            case 'set':
              store.set(op[1], op[2])
              reference.set(op[1], op[2])
              break
            case 'delete':
              store.delete(op[1])
              reference.delete(op[1])
              break
            case 'flush':
              store.flush()
              break
            case 'compact':
              store.compact()
              break
          }

          for (let start = 0; start < 8; start++) {
            expect(store.get(start).value).toBe(reference.get(start))
            expect(store.scan(start, start + 3).entries).toEqual(
              Array.from(reference.entries())
                .filter(([key]) => key >= start && key < start + 3)
                .toSorted(([left], [right]) => left - right),
            )
          }
        }
      }),
      { seed: 0x5eed },
    )
  })
})
