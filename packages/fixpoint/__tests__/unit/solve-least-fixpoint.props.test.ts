import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { type Equation, solveLeastFixpoint } from 'knotkit/fixpoint'

const input = fc.array(
  fc.record({
    seed: fc.integer({ min: 0, max: 15 }),
    left: fc.nat(11),
    right: fc.nat(11),
    intersection: fc.boolean(),
  }),
  { minLength: 1, maxLength: 12 },
)

describe('solveLeastFixpoint', () => {
  it('agrees with a full sweep from bottom on finite fact systems', () => {
    fc.assert(
      fc.property(input, (rows) => {
        const equations = rows.map(({ seed, left, right, intersection }, id): Equation<number, number> => {
          const a = left % rows.length
          const b = right % rows.length

          return {
            id,
            dependencies: [a, b],
            evaluate: (read) => seed | (intersection ? read(a) & read(b) : read(a) | read(b)),
          }
        })

        let facts = rows.map(() => 0)

        for (;;) {
          const next = equations.map(({ evaluate }) => evaluate((id) => facts[id]))

          if (next.every((value, id) => value === facts[id])) {
            break
          }

          facts = next
        }

        const result = solveLeastFixpoint({
          roots: equations.map(({ id }) => id),
          equations,
          bottom: 0,
          lessThanOrEqual: (a, b) => (a & b) === a,
          maxEvaluations: 256,
        })

        expect(result.status === 'converged' ? [...result.facts.values()] : undefined).toEqual(facts)
      }),
      { seed: 1260, numRuns: 300 },
    )
  })
})
