import { fixedWindowRateLimiter } from './fixed-window'
import type { RateLimiterFactory, RateLimiterKind } from './rate-limit'
import { slidingWindowCounterRateLimiter } from './sliding-window-counter'
import { slidingWindowLogRateLimiter } from './sliding-window-log'
import { tokenBucketRateLimiter } from './token-bucket'

/**
 * Every rate-limiting algorithm, keyed by the `kind` a meter built from it
 * reports.
 *
 * Each row takes that kind's options, so `__RATE_LIMITER_LAYOUTS[kind](preset)`
 * builds any meter. Iterate this table instead of naming factories one by one: a
 * property sweep, a benchmark, or a caller comparing kinds covers every entry,
 * and a kind added to `RATE_LIMITER_KINDS` fails to typecheck until it is
 * enrolled here too.
 */
export const __RATE_LIMITER_LAYOUTS: Readonly<{ [Kind in RateLimiterKind]: RateLimiterFactory<Kind> }> = Object.freeze({
  'fixed-window': fixedWindowRateLimiter,
  'sliding-window-log': slidingWindowLogRateLimiter,
  'sliding-window-counter': slidingWindowCounterRateLimiter,
  'token-bucket': tokenBucketRateLimiter,
})
