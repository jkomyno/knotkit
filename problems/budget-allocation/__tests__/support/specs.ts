import fc from 'fast-check'
import type { BudgetAllocationSpec } from '../../src/index'

/** Tiny instances with dyadic probabilities, so ties between channels are exact. */
export const tinySpec: fc.Arbitrary<BudgetAllocationSpec> = fc
  .record({ channelCount: fc.integer({ min: 1, max: 4 }), customerCount: fc.integer({ min: 0, max: 4 }) })
  .chain(({ channelCount, customerCount }) =>
    fc.record({
      channelCount: fc.constant(channelCount),
      customerCount: fc.constant(customerCount),
      bounds: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: channelCount, maxLength: channelCount }),
      edges: fc
        .uniqueArray(
          fc.tuple(
            fc.integer({ min: 0, max: channelCount - 1 }),
            fc.integer({ min: 0, max: Math.max(customerCount - 1, 0) }),
          ),
          { selector: ([s, t]) => `${s}:${t}`, maxLength: customerCount === 0 ? 0 : channelCount * customerCount },
        )
        .chain((pairs) =>
          fc.tuple(
            ...pairs.map(([s, t]) => fc.integer({ min: 1, max: 8 }).map((eighths) => [s, t, eighths / 8] as const)),
          ),
        ),
    }),
  )
