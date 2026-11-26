import { __CACHE_LAYOUTS, CACHE_KINDS, customCache } from 'knotkit/cache'
import type { CacheEvictionPolicy } from 'knotkit/cache'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, RangeInput } from '../../scripts/demos/types'

const scanInput: RangeInput = {
  kind: 'range',
  id: 'scan',
  label: 'Cold keys per scan',
  min: 2,
  max: 48,
  step: 2,
  value: 16,
}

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
  const [lru, sieve, , customFifo] = series
  const ceiling = ((trace.length - new Set(trace).size) / trace.length) * 100
  const firstFull = ({ y }: { readonly y: readonly number[] }): string => {
    const at = y.findIndex((rate) => rate >= ceiling - 1e-9)

    return at === -1 ? 'never' : `at ${capacities[at]}`
  }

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
            title: `SIEVE reaches the hit ceiling ${firstFull(sieve)} entries; least recently used ${firstFull(lru)}`,
            xLabel: 'Cache capacity (entries)',
            yLabel: 'Requests that hit (%)',
            xScale: 'log',
            xTicks: capacities.map((value) => ({ value, label: String(value) })),
            series: series
              .map((entry, colorIndex) => ({ ...entry, colorIndex: entry.label === 'custom FIFO' ? 5 : colorIndex }))
              .toSorted((left, right) => Number(right.colorIndex === 5) - Number(left.colorIndex === 5)),
            notes:
              customFifo.y[atCapacity] === lru.y[atCapacity]
                ? [
                    {
                      x: capacity,
                      y: lru.y[atCapacity],
                      text: `custom FIFO runs underneath, also ${lru.y[atCapacity].toFixed(1)}%`,
                      placement: 'above',
                    },
                  ]
                : [],
            references: [
              {
                axis: 'y',
                value: ceiling,
                label: `Ceiling ${ceiling.toFixed(1)}%: every repeat hits, every first request misses`,
              },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Cache eviction under one-off traffic',
  context: 'A full cache has to decide what to keep when one-off requests crowd out frequently used keys.',
  inputs: [scanInput],
  build: (values) => scanTrace(readRange(scanInput, values)),
  choices: [
    { label: 'A scan of 16 cold keys', build: () => scanTrace(16) },
    { label: 'A scan of 4 cold keys', build: () => scanTrace(4) },
  ],
}
