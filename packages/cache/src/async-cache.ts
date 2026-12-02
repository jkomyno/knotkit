import { isInvalidInputError } from 'knotkit/errors'
import type { Cache } from './cache'

/** A read-through cache that shares pending loads for the same key. */
export interface AsyncCache<in out K, in out V> {
  /**
   * Read and count a cached value as a use, or load it and store the result.
   * A miss starts the loader before returning. Concurrent misses for the same
   * key share that load. Its lifetime in the backing cache starts when the
   * value is stored. A value that exceeds capacity is returned uncached.
   *
   * The promise rejects with loader errors and other backing-cache errors.
   * Backing-cache error codes include `INVALID_CLOCK_READING`, `INVALID_VALUE`,
   * `INVALID_WEIGHT`, `INVALID_VICTIM`, and `REENTRANT_POLICY`.
   * A rejected load can be retried. A loader must not await its own key.
   */
  readonly getOrCompute: (key: K, load: (key: K) => PromiseLike<V>) => Promise<V>
  /**
   * Read a settled value without counting it as a use, or return `undefined`.
   * Reading an expired entry removes it.
   *
   * @throws {CacheInvalidInputError} `INVALID_CLOCK_READING` on a non-finite clock reading or
   * `REENTRANT_POLICY` inside a custom policy callback.
   */
  readonly peek: (key: K) => V | undefined
  /**
   * Remove a resident value and invalidate any pending result for the key.
   * Returns `true` when either was present. Existing callers still receive
   * the outcome of the invalidated load.
   *
   * @throws {CacheInvalidInputError} `INVALID_CLOCK_READING` on a non-finite clock reading or
   * `REENTRANT_POLICY` inside a custom policy callback.
   */
  readonly delete: (key: K) => boolean
  /**
   * Clear the backing cache and invalidate every pending result. Existing
   * callers still receive their load's outcome.
   *
   * @throws {CacheInvalidInputError} `REENTRANT_POLICY` inside a custom policy callback.
   */
  readonly clear: () => void
}

/**
 * Wrap a cache of settled values with asynchronous loading. Give this wrapper
 * exclusive use of the backing cache so every invalidation reaches pending
 * loads. Backing-cache callbacks must avoid reentering the wrapper. Capacity
 * and expiry apply to stored values. The pending table uses O(p) space for
 * p distinct pending keys.
 */
export function asyncCache<K, V>(cache: Cache<K, V>): AsyncCache<K, V> {
  const pending = new Map<K, Promise<V>>()

  function storeIfFits(key: K, value: V): void {
    try {
      cache.set(key, value)
    } catch (error) {
      if (!isInvalidInputError(error) || error.moduleName !== 'knotkit/cache' || error.code !== 'ENTRY_TOO_HEAVY') {
        throw error
      }
    }
  }

  return {
    getOrCompute: async (key, load) => {
      const inFlight = pending.get(key)

      if (inFlight !== undefined) {
        return inFlight
      }

      const cached = cache.get(key)

      if (cached !== undefined) {
        return cached
      }

      const { promise, resolve } = Promise.withResolvers<V>()
      const loadValue = async (): Promise<V> => {
        try {
          const value = await load(key)

          if (pending.get(key) === promise) {
            storeIfFits(key, value)
          }

          return value
        } finally {
          if (pending.get(key) === promise) {
            pending.delete(key)
          }
        }
      }

      pending.set(key, promise)
      resolve(loadValue())
      return promise
    },
    peek: (key) => cache.peek(key),
    delete: (key) => {
      const removed = cache.delete(key)

      return pending.delete(key) || removed
    },
    clear: () => {
      cache.clear()
      pending.clear()
    },
  }
}
