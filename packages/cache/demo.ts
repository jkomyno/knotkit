import { __CACHE_LAYOUTS, CACHE_KINDS, customCache } from 'knotkit/cache'
import type { CacheEvictionPolicy } from 'knotkit/cache'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function fifo(): CacheEvictionPolicy<string> {
  const keys = new Set<string>()
  return {
    added: (key) => void keys.add(key),
    used: () => {},
    deleted: (key) => void keys.delete(key),
    chooseVictim: ({ protectedKey }) => {
      for (const key of keys) {
        if (key !== protectedKey) {
          return key
        }
      }
      throw new Error('FIFO policy has no resident victim')
    },
    clear: () => keys.clear(),
  }
}

function scanTrace(scanLength: number): DemoResult {
  const capacities = [4, 6, 8, 12, 16, 24, 32, 48, 64]
  const scanRounds = 12
  const hot = ['api', 'search', 'settings', 'docs']
  const trace = Array.from({ length: scanRounds }, (_round, round) => [
    ...hot,
    ...hot,
    ...Array.from({ length: scanLength }, (_key, position) => `scan-${round}-${position}`),
    ...hot,
  ]).flat()
  const policies = [
    ...CACHE_KINDS.map((kind) => ({ label: kind, create: __CACHE_LAYOUTS[kind]<string, number> })),
    {
      label: 'custom FIFO',
      create: (options: { capacity: number }) => customCache<string, number>({ ...options, policy: fifo }),
    },
  ]
  const series = policies.map(({ label, create }) => ({
    label,
    x: capacities,
    y: capacities.map((capacity) => {
      const cache = create({ capacity })
      let hits = 0

      for (const key of trace) {
        const value = cache.get(key)
        if (value === undefined) {
          cache.set(key, 1)
        } else {
          hits += 1
        }
      }
      return (hits / trace.length) * 100
    }),
  }))
  const capacity = 8
  const atCapacity = capacities.indexOf(capacity)
  const [lru, sieve] = series

  return {
    summary: [
      `Replay ${scanRounds} rounds with four recurring keys and ${scanLength} one-off keys per round.`,
      `At ${capacity} entries, SIEVE hits ${sieve.y[atCapacity].toFixed(1)}% of requests and least recently used hits ${lru.y[atCapacity].toFixed(1)}%.`,
    ],
    figures: [
      {
        id: 'eviction-scan-trace',
        plots: [
          {
            title: 'Cache hit rate under repeated one-off scans',
            xLabel: 'Cache capacity (entries)',
            yLabel: 'Requests that hit (%)',
            series,
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Cache eviction under one-off traffic',
  context: 'A full cache has to decide what to keep when one-off requests crowd out frequently used keys.',
  build: () => scanTrace(16),
  choices: [
    { label: 'A scan of 16 cold keys', build: () => scanTrace(16) },
    { label: 'A scan of 4 cold keys', build: () => scanTrace(4) },
  ],
}
