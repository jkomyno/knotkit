import { test } from 'bun:test'
import { asyncCache, leastRecentlyUsedCache } from 'knotkit/cache'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { LRUCache } from 'lru-cache'
import assert from 'node:assert/strict'

const benchmark = benchmarkTest(test)
const sink = benchmarkSink()
const query = 'is:open'
const queries = Array.from({ length: 32 }, () => query)

async function runBurst(read: (key: string) => Promise<number | undefined>): Promise<void> {
  const values = await Promise.all(queries.map(read))

  sink[0] = values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
}

benchmark('cold search burst (callers = 32)', async ({ bench }) => {
  let loadCalls = 0

  const load = (key: string) => {
    loadCalls += 1
    return Promise.resolve(key.length)
  }
  const cache = asyncCache(leastRecentlyUsedCache<string, number>({ capacity: 16 }))
  const baseline = new LRUCache<string, number>({ max: 16, fetchMethod: load })
  const readCache = (key: string) => cache.getOrCompute(key, load)
  const readBaseline = (key: string) => baseline.fetch(key)

  for (const read of [readCache, readBaseline]) {
    const before = loadCalls

    await runBurst(read)
    assert.equal(loadCalls - before, 1)
    assert.equal(sink[0], queries.length * query.length)
  }

  await bench.compare(
    bench('asyncCache with least-recently-used', { beforeEach: () => cache.clear() }, () => runBurst(readCache)),
    bench('lru-cache fetch', { beforeEach: () => baseline.clear() }, () => runBurst(readBaseline)),
    { iterations: 1_000, time: 0, warmupIterations: 200, warmupTime: 0 },
  )
})
