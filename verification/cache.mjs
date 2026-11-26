import assert from 'node:assert/strict'
import { __CACHE_LAYOUTS, __CUSTOM_CACHE_LAYOUTS } from 'knotkit/cache'
import { referenceLeastRecentlyUsedCache } from '../packages/cache/__tests__/unit/helpers/models.ts'
import { leastRecentlyUsedPolicy } from '../packages/cache/__tests__/unit/helpers/policies.ts'
import { referenceSieveCache } from '../packages/cache/__tests__/unit/helpers/sieve-model.ts'
import { referenceS3FifoCache } from '../packages/cache/__tests__/unit/helpers/s3-fifo-model.ts'

const references = {
  'least-recently-used': referenceLeastRecentlyUsedCache,
  sieve: referenceSieveCache,
  's3-fifo': referenceS3FifoCache,
  custom: referenceLeastRecentlyUsedCache,
}

export const policies = Object.entries({ ...__CACHE_LAYOUTS, ...__CUSTOM_CACHE_LAYOUTS }).flatMap(([kind, factory]) =>
  [false, true].map((weighted) => ({
    pkg: 'cache',
    factory: factory.name,
    kinds: [kind],
    model: 'Cache',
    scenario: weighted ? 'weighted-ttl' : 'unit',
    constants: `Weighted = ${weighted ? 'TRUE' : 'FALSE'}`,
    actions: [
      'set(a)',
      'set(b)',
      'set(c)',
      'get(a)',
      'delete(b)',
      ...(weighted ? ['advance clock by TTL', 'deleteExpired'] : []),
    ],
    depth: weighted ? 4 : 6,
    replay(history) {
      let time = 0
      const options = {
        capacity: weighted ? 4 : 2,
        policy: leastRecentlyUsedPolicy,
        ...(weighted ? { weigh: (key) => key, timeToLive: 1, clock: () => time } : {}),
      }
      const cache = factory(options)
      const reference = references[kind](options)

      for (const op of history) {
        if (op <= 3) {
          assert.deepEqual(cache.set(op, op), reference.set(op, op))
        }

        if (op === 4) {
          assert.equal(cache.get(1), reference.get(1))
        }

        if (op === 5) {
          assert.equal(cache.delete(2), reference.delete(2))
        }

        if (op === 6) {
          time++
        }

        if (op === 7) {
          assert.equal(cache.deleteExpired(), reference.deleteExpired())
        }
      }

      assert.equal(cache.size, reference.size)
      assert.equal(cache.totalWeight, reference.totalWeight)

      for (const key of [1, 2, 3]) {
        assert.equal(cache.peek(key), reference.peek(key))
      }

      return [cache.size, cache.totalWeight, [1, 2, 3].map((key) => Number(cache.has(key)))]
    },
  })),
)

policies.push({
  pkg: 'cache',
  factory: 'customCache',
  kinds: ['custom'],
  model: 'CustomPolicy',
  scenario: 'victim-callback',
  actions: ['set(a)', 'set(b)', 'select resident', 'select missing key', 'read inside callback'],
  depth: 4,
  replay(history) {
    let mode = 3
    const cache = __CUSTOM_CACHE_LAYOUTS.custom({
      capacity: 1,
      policy(capacity) {
        const policy = leastRecentlyUsedPolicy(capacity)

        return {
          ...policy,
          chooseVictim(context) {
            if (mode === 4) {
              return 0
            }

            if (mode === 5) {
              cache.peek(1)
            }

            return policy.chooseVictim(context)
          },
        }
      },
    })

    for (const op of history) {
      if (op > 2) {
        mode = op
      } else if (mode > 3 && cache.size && !cache.has(op)) {
        assert.throws(() => cache.set(op, op), { code: mode === 4 ? 'INVALID_VICTIM' : 'REENTRANT_POLICY' })
      } else {
        cache.set(op, op)
      }
    }

    const keys = [...cache.keys()]

    assert.equal(keys.length, cache.size)
    assert.ok(keys.length <= 1)
    return keys[0] ?? 0
  },
})
