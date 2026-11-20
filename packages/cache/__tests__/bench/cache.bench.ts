import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { CACHE_KINDS, __CACHE_LAYOUTS, customCache } from '../../src'
import { leastRecentlyUsedPolicy } from '../unit/helpers/policies'
import { type ReadThroughTarget, replay, scanTrace, type Trace, zipfTrace } from '../unit/helpers/traces'

const sink = benchmarkSink()

const BENCH_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const CAPACITY = 1_000

function naiveMapLeastRecentlyUsed(capacity: number): ReadThroughTarget {
  const entries = new Map<number, number>()

  return {
    get: (key) => {
      const value = entries.get(key)

      if (value === undefined) {
        return undefined
      }

      entries.delete(key)
      entries.set(key, value)
      return value
    },
    set: (key, value) => {
      if (entries.has(key)) {
        entries.delete(key)
      } else if (entries.size >= capacity) {
        entries.delete(entries.keys().next().value!)
      }

      entries.set(key, value)
    },
  }
}

interface Workload {
  readonly label: string
  readonly trace: Trace
}

const WORKLOADS: readonly Workload[] = [
  { label: 'zipf', trace: zipfTrace({ keys: 10_000, exponent: 1, length: 50_000, seed: 0x5eed }) },
  { label: 'scan', trace: scanTrace({ hotKeys: 900, warmRounds: 3, scanLength: 20_000 }) },
]

for (const { label, trace } of WORKLOADS) {
  test(`read-through replay (trace = ${label}, capacity = ${CAPACITY.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      ...CACHE_KINDS.map((kind) =>
        bench(kind, () => {
          sink[0] = replay(__CACHE_LAYOUTS[kind]<number, number>({ capacity: CAPACITY }), trace)
        }),
      ),
      bench('custom (least-recently-used policy)', () => {
        sink[0] = replay(customCache<number, number>({ capacity: CAPACITY, policy: leastRecentlyUsedPolicy }), trace)
      }),
      bench('naive Map least-recently-used', () => {
        sink[0] = replay(naiveMapLeastRecentlyUsed(CAPACITY), trace)
      }),
      BENCH_OPTIONS,
    )
  })
}
