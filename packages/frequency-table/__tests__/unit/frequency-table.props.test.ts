import { describe, expect, it } from 'bun:test'
import { layoutRows } from 'knotkit/testing'
import fc from 'fast-check'
import { FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS } from '../../src'

describe.each(layoutRows(FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS))('%s', (_kind, create) => {
  it('matches a frequency array after each update or clear', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 32 }),
        fc.array(
          fc.record({
            key: fc.nat(255),
            delta: fc.integer({ min: -3, max: 5 }),
            clear: fc.nat(15),
          }),
          { minLength: 1, maxLength: 80 },
        ),
        (capacity, operations) => {
          const table = create(capacity)
          const counts = Array<number>(capacity).fill(0)

          for (const op of operations) {
            const key = op.key % capacity

            if (op.clear === 0) {
              table.clear()
              counts.fill(0)
            } else {
              const delta = Math.max(-counts[key], op.delta)

              table.add(key, delta)
              counts[key] += delta
            }

            const ordered = counts.flatMap((count, k) => Array<number>(count).fill(k))
            const end = op.key % (capacity + 1)
            const start = Math.min(key, end)

            expect(counts.map((_, k) => table.count(k))).toEqual(counts)
            expect(table.size).toBe(ordered.length)
            expect(table.prefixSum(end)).toBe(ordered.filter((k) => k < end).length)
            expect(table.rangeSum(start, end)).toBe(ordered.filter((k) => k >= start && k < end).length)
            expect(ordered.map((_, i) => table.at(i))).toEqual(ordered)
            expect(ordered.map((_, i) => table.at(i - ordered.length))).toEqual(ordered)
          }
        },
      ),
      { seed: 20261119, numRuns: 200 },
    )
  })
})
