import assert from 'node:assert/strict'
import { asyncCache, leastRecentlyUsedCache } from 'knotkit/cache'

const key = 'query'
const failure = new Error('load failed')
const depth = 5

export const asyncCacheLoads = {
  pkg: 'cache',
  factory: 'asyncCache',
  kinds: [],
  model: 'AsyncCache',
  scenario: 'async-loads',
  depth,
  actions: ['lookup', 'delete', 'clear', 'resolve oldest', 'resolve newest', 'reject oldest', 'resolve oversized'],
  async replay(history) {
    const cache = asyncCache(leastRecentlyUsedCache({ capacity: 1, weigh: (_key, value) => (value > depth ? 2 : 1) }))
    const waiting = []

    let loads = 0

    for (const op of history) {
      if (op === 1) {
        const gate = Promise.withResolvers()

        let loadValue

        const result = cache
          .getOrCompute(key, () => {
            loads += 1
            loadValue = loads
            return gate.promise
          })
          .then(
            (value) => ({ value }),
            (error) => ({ error }),
          )

        if (loadValue !== undefined) {
          waiting.push({ gate, value: loadValue, result })
        }
      } else if (op === 2) {
        cache.delete(key)
      } else if (op === 3) {
        cache.clear()
      } else {
        const load = op === 5 ? waiting.pop() : waiting.shift()

        if (load === undefined) {
          continue
        }

        if (op === 6) {
          load.gate.reject(failure)
          assert.deepEqual(await load.result, { error: failure })
        } else {
          const value = op === 7 ? load.value + depth : load.value

          load.gate.resolve(value)
          assert.deepEqual(await load.result, { value })
        }
      }
    }

    return [loads, cache.peek(key) ?? 0]
  },
}
