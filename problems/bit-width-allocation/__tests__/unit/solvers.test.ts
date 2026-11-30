import fc from 'fast-check'
import { expect, it, expectTypeOf } from 'bun:test'
import {
  allocationProblem,
  ALLOCATORS,
  BitCount,
  dynamicAllocation,
  exhaustiveAllocation,
  greedyAllocation,
  type Allocator,
} from 'src'

it('returns feasible witnesses and matches exhaustive loss and cost on small tables', () => {
  const layer = fc.record({
    parameters: fc.integer({ min: 1, max: 8 }),
    options: fc.uniqueArray(
      fc.record({ width: fc.integer({ min: 1, max: 5 }), loss: fc.integer({ min: 0, max: 40 }) }),
      { minLength: 1, maxLength: 4, selector: (o) => o.width },
    ),
  })

  fc.assert(
    fc.property(fc.array(layer, { maxLength: 6 }), fc.nat(12), fc.nat(100), (layers, overhead, limit) => {
      const problem = allocationProblem(layers, BitCount.make(overhead))
      const budget = BitCount.make(limit)
      const exact = exhaustiveAllocation(problem, budget)
      const cheapest = layers.reduce(
        (cost, l) => cost + l.parameters * Math.min(...l.options.map((o) => o.width)),
        overhead,
      )

      expect(exact === undefined).toBe(cheapest > budget)
      const optimal = dynamicAllocation(problem, budget)

      expect([optimal?.loss, optimal?.bits]).toEqual([exact?.loss, exact?.bits])

      for (const solve of Object.values(ALLOCATORS)) {
        const result = solve(problem, budget)

        expect(result === undefined).toBe(cheapest > budget)

        if (!exact || !result) {
          continue
        }

        expect(result.widths).toHaveLength(layers.length)
        expect(result.bits).toBe(layers.reduce((cost, l, i) => cost + l.parameters * result.widths[i], overhead))
        expect(result.loss).toBe(
          layers.reduce((loss, l, i) => loss + l.options.find((o) => o.width === result.widths[i])!.loss, 0),
        )
        expect(result.bits).toBeLessThanOrEqual(limit)
        expect(result.loss).toBeGreaterThanOrEqual(exact.loss)
      }
    }),
    { seed: 26157, numRuns: 300 },
  )
})

it('requires constructed bit counts at solver boundaries', () => {
  expectTypeOf<Parameters<Allocator>[1]>().toEqualTypeOf<BitCount>()
  expectTypeOf(greedyAllocation).toEqualTypeOf<Allocator>()
})

it('rejects invalid storage counts and malformed width choices', () => {
  for (const value of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => BitCount.make(value)).toThrowError(expect.objectContaining({ code: 'INVALID_BIT_COUNT' }))
  }

  for (const [parameters, widths, loss] of [
    [0, [2], 1],
    [2, [], 0],
    [2, [2, 2], 0],
    [2, [0], 1],
    [2, [2], NaN],
    [2, [2], -1],
    [Number.MAX_SAFE_INTEGER, [2], 0],
  ] as const) {
    expect(() =>
      allocationProblem([{ parameters, options: widths.map((width) => ({ width, loss })) }], BitCount.make(0)),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_LAYER' }))
  }
})
