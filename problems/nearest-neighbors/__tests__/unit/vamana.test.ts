import { describe, expect, it } from 'bun:test'
import { buildVamana } from 'src/vamana'
import fc from 'fast-check'

describe('buildVamana', () => {
  it('produces deterministic bounded adjacency with no duplicate or self links', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: -8, max: 8 }), fc.integer({ min: -8, max: 8 })), {
          minLength: 1,
          maxLength: 20,
        }),
        fc.integer({ min: 1, max: 8 }),
        (vectors, degree) => {
          const opts = { degree, buildWidth: Math.max(degree, 10), alpha: 1.2, seed: 173 }
          const built = buildVamana(vectors, opts)

          expect(built).toEqual(buildVamana(vectors, opts))
          const reachable = new Set([built.entry])

          for (const id of reachable) {
            for (const neighbor of built.graph[id]) {
              reachable.add(neighbor)
            }
          }

          expect(reachable.size).toBe(vectors.length)

          for (const [id, list] of built.graph.entries()) {
            expect(new Set(list).size).toBe(list.length)
            expect(list.length).toBeLessThanOrEqual(degree)
            expect(list.every((v) => v !== id && v >= 0 && v < vectors.length)).toBe(true)
          }
        },
      ),
      { numRuns: 40, seed: 42 },
    )
  })
})
