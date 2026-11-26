import type { Cache, CacheVictimContext, CustomCacheOptions } from './cache'
import { type CachePolicy, createCache } from './internal/kernel'
import { SLOT_LIVE, type SlotStore } from './internal/slot-store'
import { assertOutsidePolicyCallback, assertVictimSlot } from './internal/validation'

/** The callbacks that report one key, named as `CacheEvictionPolicy` names them. */
type KeyEvent = 'added' | 'used' | 'deleted'

/**
 * Create a {@link Cache} that evicts in the order a caller-supplied
 * `CacheEvictionPolicy` chooses.
 *
 * Choose it when none of the built-in policies fits: a cost-aware, priority,
 * or domain-ordered eviction. The options are those of every built-in factory
 * plus `policy`, which is called once, after the options are validated, with
 * the validated capacity. The cache keeps owning entries, weights, expiry,
 * and iteration; the policy sees keys only, never the cache's storage.
 *
 * The cache calls the policy synchronously:
 *
 * - `added(key)` after `set` stores a key it did not hold;
 * - `used(key)` after `get` finds the key, or after `set` replaces it;
 * - `chooseVictim(context)` each time `set` needs room, before anything is
 *   removed for that eviction, then `deleted(victim)`;
 * - `deleted(key)` whenever a key leaves for any reason but `clear`:
 *   `delete`, eviction, or an expired entry that a read, `set`, or
 *   `deleteExpired` drops;
 * - `clear()`, when present, on `clear`.
 *
 * `peek` and `has` never report a use; they report `deleted` only when
 * they drop an entry they find expired. An expired victim is dropped without
 * being returned from `set`, as with the built-in policies. A custom cache
 * keeps no ghosts of evicted keys.
 *
 * The answer of `chooseVictim` is checked before anything is removed for it:
 * a key the cache does not hold, or the key being set, throws
 * `INVALID_VICTIM`. While any callback runs, a call into the same cache's
 * `get`, `peek`, `has`, `set`, `delete`, `deleteExpired`, `clear`,
 * `keys`, `values`, `entries`, or a step of one of their walks throws
 * `REENTRANT_POLICY`; a step that throws it ends that walk.
 *
 * An error a callback throws propagates. What it leaves behind:
 *
 * - `chooseVictim` throwing, or answering an invalid key, leaves the cache
 *   unchanged when it happens on the first eviction of a `set`. When one
 *   `set` evicts several entries for a heavy write, the evictions already
 *   made stand, and were reported to `deleted`; the new value is not stored.
 *   Either way, an expired entry of the key being set may already have been
 *   dropped, which no read could have told apart.
 * - `deleted` throwing leaves the key in the cache: the call that was
 *   removing it stops before it does.
 * - `added` and `used` run after the write or read they report, so when
 *   either throws, the value is already stored and counted.
 * - `clear` throwing leaves every entry in place.
 *
 * In each case the policy's own bookkeeping is whatever the throwing callback
 * left, and the cache stays usable.
 *
 * Costs are those of the policy plus a constant per operation: one wrapper
 * call and one flag check on every member, a `try`/`finally` around every
 * callback, and one extra key lookup per eviction to validate the victim.
 * Expect it to run slower than the built-in policies, which keep their order
 * in the slot store's typed arrays rather than in caller objects.
 *
 * @throws {CacheInvalidInputError} At construction, with `INVALID_CAPACITY`,
 * `MISSING_CLOCK`, or `INVALID_TIME_TO_LIVE` as every factory does. From
 * `set`, `INVALID_VICTIM` as described above, besides the codes every
 * {@link Cache} member throws; from every member but `kind`, `size`, and
 * `totalWeight`, `REENTRANT_POLICY` when called from inside a callback.
 *
 * @example
 * ```ts
 * // Evict the oldest key first, ignoring reads: first-in, first-out.
 * function firstInFirstOut<K>(): CacheEvictionPolicy<K> {
 *   const order = new Set<K>()
 *   return {
 *     added: (key) => void order.add(key),
 *     used: () => {},
 *     deleted: (key) => void order.delete(key),
 *     chooseVictim: ({ protectedKey }) => [...order].find((key) => key !== protectedKey)!,
 *     clear: () => order.clear(),
 *   }
 * }
 *
 * const cache = customCache<string, number>({ capacity: 2, policy: firstInFirstOut })
 * cache.set('a', 1)
 * cache.set('b', 2)
 * cache.get('a')
 * cache.set('c', 3) // [{ key: 'a', value: 1 }]
 * ```
 */
export function customCache<K, V>(options: CustomCacheOptions<K, V>): Cache<K, V> {
  const createEvictionPolicy = options.policy

  // One flag for the whole cache, set while any policy callback runs. It lives
  // here rather than in the kernel so the built-in policies never check it.
  let insideCallback = false
  // The flag is read here first, so the common path makes no call.
  const guard = (): void => {
    if (insideCallback) {
      assertOutsidePolicyCallback(insideCallback)
    }
  }

  function adapt(store: SlotStore<K, V>, capacity: number): CachePolicy {
    const policy = createEvictionPolicy(capacity)
    /** The live slot holding the key, or 0. */
    const residentSlot = (key: K): number => {
      const slot = store.slotOf(key)

      return slot !== 0 && store.stateAt(slot) >= SLOT_LIVE ? slot : 0
    }
    // Called as `policy[event](...)`, never detached, so a policy written as a
    // class keeps its `this`.
    const report = (event: KeyEvent, slot: number): void => {
      const key = store.keyAt(slot)

      insideCallback = true

      try {
        policy[event](key)
      } finally {
        insideCallback = false
      }
    }

    return Object.freeze({
      attach: (slot: number) => report('added', slot),
      hit: (slot: number) => report('used', slot),
      replace: (slot: number) => report('used', slot),
      evict: (protect: number, now: number) => {
        const context: CacheVictimContext<K> = {
          protectedKey: protect === 0 ? undefined : store.keyAt(protect),
          isExpired: (key) => {
            const slot = residentSlot(key)

            return slot !== 0 && store.isExpired(slot, now)
          },
        }

        let victim: K
        insideCallback = true

        try {
          victim = policy.chooseVictim(context)
        } finally {
          insideCallback = false
        }

        const slot = assertVictimSlot(residentSlot(victim), protect)

        report('deleted', slot)
        return slot
      },
      detach: (slot: number) => report('deleted', slot),
      clear: () => {
        if (policy.clear === undefined) {
          return
        }

        insideCallback = true

        try {
          policy.clear()
        } finally {
          insideCallback = false
        }
      },
    })
  }

  const cache = createCache<K, V>('custom', options, adapt)

  /** Check the flag before every step, so a walk started outside a callback cannot be advanced inside one. */
  function* guardSteps<T>(walk: Iterator<T>): Generator<T, undefined, undefined> {
    for (;;) {
      guard()
      const step = walk.next()

      if (step.done === true) {
        return undefined
      }

      yield step.value
    }
  }

  return {
    kind: cache.kind,
    get size() {
      return cache.size
    },
    get totalWeight() {
      return cache.totalWeight
    },
    get: (key) => {
      guard()
      return cache.get(key)
    },
    peek: (key) => {
      guard()
      return cache.peek(key)
    },
    has: (key) => {
      guard()
      return cache.has(key)
    },
    set: (key, value) => {
      guard()
      return cache.set(key, value)
    },
    delete: (key) => {
      guard()
      return cache.delete(key)
    },
    clear: () => {
      guard()
      cache.clear()
    },
    deleteExpired: () => {
      guard()
      return cache.deleteExpired()
    },
    keys: () => {
      guard()
      return guardSteps(cache.keys())
    },
    values: () => {
      guard()
      return guardSteps(cache.values())
    },
    entries: () => {
      guard()
      return guardSteps(cache.entries())
    },
  }
}
