import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { scriptedRandomSource } from 'knotkit/testing'
import { type ContextItem, densityGreedyContextSelection, type PrefixCacheCost } from 'src'

interface Evidence extends ContextItem {
  readonly value: number
  readonly topic?: string
  readonly cacheHit?: number
}

const value = (item: Evidence): number => item.value
const ids = (items: Iterable<ContextItem>): (string | number)[] => Array.from(items, (item) => item.id)

function runWithCache(prefixCache?: PrefixCacheCost<Evidence>): {
  selected: (string | number)[]
  density: number | undefined
} {
  const selection = densityGreedyContextSelection<Evidence>({
    budget: 4,
    windowWidth: 5,
    marginalGain: value,
    ...(prefixCache && { prefixCache }),
  })

  selection.insert({ id: 'uncached', tokens: 4, value: 8 })
  selection.insert({ id: 'cached', tokens: 4, value: 4, cacheHit: 1 })
  expect(selection.tokens).toBe(4)
  return { selected: ids(selection), density: selection.density('cached') }
}

const hitProbability = (item: Evidence): number => item.cacheHit ?? 0

describe('densityGreedyContextSelection', () => {
  it('ranks a sampled refill by density and refreshes stale gains after each pick', () => {
    const random = scriptedRandomSource([0, 0, 0])
    const selection = densityGreedyContextSelection<Evidence>({
      budget: 6,
      windowWidth: 10,
      sampling: { random: random.source, sampleSize: 3 },
      marginalGain: (item, selected) =>
        Math.max(
          0,
          item.value - Math.max(0, ...Array.from(selected, (other) => (other.topic === item.topic ? other.value : 0))),
        ),
    })

    selection.insert({ id: 'incumbent', tokens: 6, value: 600, topic: 'incumbent' })
    selection.insert({ id: 'dense', tokens: 2, value: 12, topic: 'shared' })
    selection.insert({ id: 'large', tokens: 5, value: 50, topic: 'large' })
    selection.insert({ id: 'overlap', tokens: 2, value: 10, topic: 'shared' })
    selection.insert({ id: 'other', tokens: 4, value: 16, topic: 'other' })

    expect(selection.density('dense')).toBe(6)
    expect(selection.marginalGain('large')).toBe(50)
    expect(selection.remove('incumbent')).toBe(true)
    expect(ids(selection)).toEqual(['dense', 'other'])
    expect(selection.tokens).toBe(6)
    expect(selection.marginalGain('overlap')).toBe(0)
    expect(selection.marginalGain('dense')).toBe(12)
  })

  it('evicts lower-density items together and enforces the raw token budget', () => {
    const selection = densityGreedyContextSelection<Evidence>({ budget: 8, windowWidth: 8, marginalGain: value })

    selection.insert({ id: 'first', tokens: 3, value: 3 })
    selection.insert({ id: 'second', tokens: 3, value: 6 })
    selection.insert({ id: 'keep', tokens: 2, value: 30 })

    expect(selection.insert({ id: 'replace', tokens: 6, value: 18 })).toBe(true)
    expect(ids(selection)).toEqual(['keep', 'replace'])
    expect(selection.tokens).toBe(8)
    expect(selection.insert({ id: 'oversized', tokens: 9, value: 1_000 })).toBe(false)
    expect(selection.insert({ id: 'tied', tokens: 6, value: 18 })).toBe(false)
    expect(ids(selection)).toEqual(['keep', 'replace'])
  })

  it('recomputes removal density when a tentative eviction makes retained evidence less redundant', () => {
    const selection = densityGreedyContextSelection<ContextItem & { readonly facts: readonly string[] }>({
      budget: 7,
      windowWidth: 8,
      marginalGain: (item, selected) => {
        const covered = new Set(Array.from(selected).flatMap((other) => other.facts))

        return item.facts.filter((fact) => !covered.has(fact)).length
      },
    })

    selection.insert({ id: 'first', tokens: 2, facts: ['shared', 'a'] })
    selection.insert({ id: 'second', tokens: 3, facts: ['shared', 'b'] })
    selection.insert({ id: 'third', tokens: 2, facts: ['c'] })

    expect(selection.insert({ id: 'arrival', tokens: 5, facts: ['d', 'e', 'f'] })).toBe(true)
    expect(ids(selection)).toEqual(['first', 'arrival'])
  })

  it('discounts cache hits for ranking and agrees with pure density when disabled', () => {
    const pure = runWithCache()

    expect(pure).toEqual({ selected: ['uncached'], density: 1 })
    expect(runWithCache({ hitProbability, cachedTokenPrice: 1 })).toEqual(pure)
    expect(runWithCache({ hitProbability, cachedTokenPrice: 0.1 })).toEqual({ selected: ['cached'], density: 10 })
  })

  it('expires candidates by arrival and keeps a reinserted ID when its old slot expires', () => {
    const selection = densityGreedyContextSelection<Evidence>({ budget: 4, windowWidth: 3, marginalGain: value })

    selection.insert({ id: 'reused', tokens: 4, value: 4 })
    selection.insert({ id: 'pending', tokens: 4, value: 2 })
    expect(selection.remove('reused')).toBe(true)
    expect(ids(selection)).toEqual(['pending'])
    selection.insert({ id: 'reused', tokens: 4, value: 8 })
    selection.insert({ id: 'first-new', tokens: 4, value: 1 })
    expect(selection.density('reused')).toBe(2)
    selection.insert({ id: 'second-new', tokens: 4, value: 3 })
    expect(selection.marginalGain('pending')).toBeUndefined()
    selection.insert({ id: 'third-new', tokens: 4, value: 2 })
    expect(selection.marginalGain('reused')).toBeUndefined()
    expect(ids(selection)).toEqual(['second-new'])
  })

  it('keeps selected tokens within budget through generated insertions and removals', () => {
    const entry = fc.record({ tokens: fc.integer({ min: 1, max: 12 }), value: fc.nat(50), remove: fc.boolean() })

    fc.assert(
      fc.property(fc.nat(20), fc.integer({ min: 1, max: 8 }), fc.array(entry), (budget, windowWidth, steps) => {
        const selection = densityGreedyContextSelection<Evidence>({ budget, windowWidth, marginalGain: value })

        for (const [id, step] of steps.entries()) {
          selection.insert({ id, tokens: step.tokens, value: step.value })

          if (step.remove) {
            selection.remove(id - 2)
          }

          const selected = [...selection]
          const tokens = selected.reduce((sum, item) => sum + item.tokens, 0)

          expect(selection.tokens).toBe(tokens)
          expect(tokens).toBeLessThanOrEqual(budget)
          expect(selected.every((item) => Number(item.id) > id - windowWidth)).toBe(true)
        }
      }),
    )
  })
})
