import { benchmarkSink } from '@knotkit/testing'
import { test } from 'vitest'
import { CACHE_KINDS, CACHE_LAYOUTS, customCache } from 'src'
import { leastRecentlyUsedPolicy } from '../unit/helpers/policies'
import { type ReadThroughTarget, replay, scanTrace, type Trace, zipfTrace } from '../unit/helpers/traces'

/**
 * Scratch slot that every timed body writes its hit count into, so the
 * optimiser cannot drop work whose result is otherwise unobserved.
 */
const sink = benchmarkSink()

/**
 * A replay of tens of thousands of requests costs milliseconds, so a few
 * dozen samples keep the suite short while one garbage collection pause still
 * does not move the mean much.
 */
const BENCH_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const CAPACITY = 1_000

/**
 * Naive baseline: a `Map` kept in recency order by deleting and reinserting
 * a key on every use, evicting its first key when full. It is the
 * least-recently-used cache someone writes before reaching for a library, and
 * what every policy here pays its bookkeeping against.
 */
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

// Traces are built once, outside every timed body.
const WORKLOADS: readonly Workload[] = [
  // 50 000 draws over 10 000 keys at exponent 1: about two thirds of requests
  // hit at this capacity, so the mix leans to `get`.
  { label: 'zipf', trace: zipfTrace({ keys: 10_000, exponent: 1, length: 50_000, seed: 0x5eed }) },
  // A hot set of 900 read three times, then 20 000 keys read once: almost
  // every scanned request is a miss followed by a `set` that evicts.
  { label: 'scan', trace: scanTrace({ hotKeys: 900, warmRounds: 3, scanLength: 20_000 }) },
]

for (const { label, trace } of WORKLOADS) {
  // Every timed body builds an empty cache and replays the whole trace
  // read-through: `get` each key, `set` it on a miss. The cache mutates, so
  // construction is part of every sample; it is one small allocation against
  // tens of thousands of operations.
  test(`read-through replay (trace = ${label}, capacity = ${CAPACITY.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      ...CACHE_KINDS.map((kind) =>
        bench(kind, () => {
          sink[0] = replay(CACHE_LAYOUTS[kind]<number, number>({ capacity: CAPACITY }), trace)
        }),
      ),
      // The same least-recently-used order, supplied as a custom policy over a
      // `Map`: the row measures what the adapter and a caller-object policy cost
      // against the built-in that keeps its order in typed arrays.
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
