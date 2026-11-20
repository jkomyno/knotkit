import type { CacheFactory, CacheKind, CustomCacheFactory, CustomCacheKind } from './cache'
import { customCache } from './custom-cache'
import { leastRecentlyUsedCache } from './least-recently-used-cache'
import { s3FifoCache } from './s3-fifo-cache'
import { sieveCache } from './sieve-cache'

/**
 * Every eviction policy, keyed by the `kind` a cache built from it reports.
 *
 * Every factory takes the same options record, so `__CACHE_LAYOUTS[kind](options)`
 * builds any policy. Iterate this table instead of naming factories one by
 * one: a property sweep, a benchmark, or a caller comparing policies covers
 * every entry, and a policy added to `CACHE_KINDS` fails to typecheck until
 * it is enrolled here too.
 */
export const __CACHE_LAYOUTS: Readonly<Record<CacheKind, CacheFactory>> = Object.freeze({
  'least-recently-used': leastRecentlyUsedCache,
  sieve: sieveCache,
  's3-fifo': s3FifoCache,
})

/**
 * Every cache built from a caller-supplied eviction policy, keyed by `kind`.
 *
 * Kept apart from {@link __CACHE_LAYOUTS} because its factories also take a
 * `policy`, so one table would need a signature that fits neither call site.
 */
export const __CUSTOM_CACHE_LAYOUTS: Readonly<Record<CustomCacheKind, CustomCacheFactory>> = Object.freeze({
  custom: customCache,
})
