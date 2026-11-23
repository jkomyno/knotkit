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
 * builds any meter.
 */
export const __RATE_LIMITER_LAYOUTS: Readonly<{ [Kind in RateLimiterKind]: RateLimiterFactory<Kind> }> = Object.freeze({
  'fixed-window': fixedWindowRateLimiter,
  'sliding-window-log': slidingWindowLogRateLimiter,
  'sliding-window-counter': slidingWindowCounterRateLimiter,
  'token-bucket': tokenBucketRateLimiter,
})
