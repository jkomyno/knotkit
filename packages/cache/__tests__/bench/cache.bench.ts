import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { LRUCache } from 'lru-cache'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { CACHE_KINDS, __CACHE_LAYOUTS, customCache, type CacheKind } from '../../src'
import { leastRecentlyUsedPolicy } from '../unit/helpers/policies'
import { type ReadThroughTarget, replay, scanTrace, type Trace, zipfTrace } from '../unit/helpers/traces'

const benchmark = benchmarkTest(test)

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
  const runBuiltIn = (kind: CacheKind) => replay(__CACHE_LAYOUTS[kind]<number, number>({ capacity: CAPACITY }), trace)
  const runMapLru = () => replay(naiveMapLeastRecentlyUsed(CAPACITY), trace)
  const runLibraryLru = () => replay(new LRUCache<number, number>({ max: CAPACITY }), trace)
  const runCustomLru = () =>
    replay(customCache<number, number>({ capacity: CAPACITY, policy: leastRecentlyUsedPolicy }), trace)

  benchmark(`read-through replay (trace = ${label}, capacity = ${CAPACITY.toLocaleString()})`, async ({ bench }) => {
    const expectedHits = runMapLru()

    assert.strictEqual(runBuiltIn('least-recently-used'), expectedHits, 'least-recently-used')
    assert.strictEqual(runCustomLru(), expectedHits, 'custom least-recently-used policy')
    assert.strictEqual(runLibraryLru(), expectedHits, 'lru-cache')

    await bench.compare(
      ...CACHE_KINDS.map((kind) =>
        bench(kind, () => {
          sink[0] = runBuiltIn(kind)
        }),
      ),
      bench('custom (least-recently-used policy)', () => {
        sink[0] = runCustomLru()
      }),
      bench('naive Map least-recently-used', () => {
        sink[0] = runMapLru()
      }),
      bench('lru-cache', () => {
        sink[0] = runLibraryLru()
      }),
      BENCH_OPTIONS,
    )
  })
}
