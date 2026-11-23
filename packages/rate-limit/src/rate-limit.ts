import type { Clock } from 'knotkit/cache'

/** The four algorithms a rate limit ships, each a different promise about a trailing window. */
export const RATE_LIMITER_KINDS: readonly [
  'fixed-window',
  'sliding-window-log',
  'sliding-window-counter',
  'token-bucket',
] = Object.freeze(['fixed-window', 'sliding-window-log', 'sliding-window-counter', 'token-bucket'] as const)

/** One of the algorithms {@link RATE_LIMITER_KINDS} names. */
export type RateLimiterKind = (typeof RATE_LIMITER_KINDS)[number]

/**
 * The `kind` a caller-supplied meter reports.
 *
 * Kept out of {@link RATE_LIMITER_KINDS} because no factory here builds it: a
 * custom meter is the caller's own object, and a table accepts it for the same
 * reason it accepts a built-in one.
 */
export type CustomRateMeterKind = 'custom'

/** Every outcome a rate limit reports: the three a meter returns, and the one only a keyed table does. */
export const RATE_LIMIT_OUTCOMES: readonly ['allowed', 'denied', 'never-fits', 'refused'] = Object.freeze([
  'allowed',
  'denied',
  'never-fits',
  'refused',
] as const)

/** One of the outcomes {@link RATE_LIMIT_OUTCOMES} names. */
export type RateLimitOutcome = (typeof RATE_LIMIT_OUTCOMES)[number]

/** The two behaviors a keyed table applies to a new key it has no room for. */
export const KEYED_TABLE_FULL_CHOICES: readonly ['refuse', 'allow-untracked'] = Object.freeze([
  'refuse',
  'allow-untracked',
] as const)

/** One of the behaviors {@link KEYED_TABLE_FULL_CHOICES} names. */
export type KeyedTableFullChoice = (typeof KEYED_TABLE_FULL_CHOICES)[number]

/** The request fits and has been spent. */
export interface AllowedDecision {
  readonly outcome: 'allowed'
}

/** The request does not fit yet. */
export interface DeniedDecision {
  readonly outcome: 'denied'
  /**
   * The least whole number of milliseconds after which the same request
   * succeeds with no other traffic, never below `1`.
   */
  readonly retryAfter: number
}

/**
 * The request can never fit: its weight exceeds the meter's capacity, so no
 * wait changes the answer.
 */
export interface NeverFitsDecision {
  readonly outcome: 'never-fits'
}

/** One decision a meter returns. */
export type RateLimitDecision = AllowedDecision | DeniedDecision | NeverFitsDecision

/**
 * A rate-limit algorithm's state for one key.
 *
 * The same contract serves the two built-in-and-custom cases: a factory here
 * builds one, and any object a caller supplies that meets these members works
 * in a keyed table.
 *
 * `take` and `peek` answer the same question and differ only in whether the
 * weight is spent. Neither changes state on a denial.
 */
export interface RateMeter {
  /** The algorithm this meter runs: a built-in kind, or `'custom'` for a caller-supplied one. */
  readonly kind: RateLimiterKind | CustomRateMeterKind
  /**
   * The most weight one instant can admit from a fresh state. It bounds a
   * single request: a weight above it is `never-fits`, in every kind.
   */
  readonly capacity: number
  /**
   * Spend `weight` when the request is allowed, otherwise report why not.
   *
   * @throws {RateLimitInvalidInputError} With code `INVALID_WEIGHT` when
   * `weight` is not a positive safe integer, or `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number. The meter is unchanged
   * after either.
   */
  readonly take: (weight: number) => RateLimitDecision
  /**
   * Return the decision {@link take} would return for `weight` without
   * spending it.
   *
   * @throws {RateLimitInvalidInputError} With code `INVALID_WEIGHT` when
   * `weight` is not a positive safe integer, or `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly peek: (weight: number) => RateLimitDecision
  /**
   * The instant, in whole milliseconds of the injected clock, at which this
   * meter's state equals a fresh one's, so dropping it cannot change a later
   * decision.
   *
   * It never decreases: a later call returns an instant at or after the one an
   * earlier call returned. A keyed table relies on that, and keeps the instant
   * it read when it created a key as a lower bound on every later one.
   *
   * @throws {RateLimitInvalidInputError} With code `INVALID_CLOCK_READING`
   * when the injected clock returns a non-finite number.
   */
  readonly freshAt: () => number
}

/**
 * Build a meter over the reading its owner supplies.
 *
 * A keyed table passes its own clamped reading, so every meter it holds shares
 * one highest reading; a standalone factory clamps the caller's clock itself.
 * Either way the meter reads only through the function it was given.
 */
export type RateMeterFactory = (clock: Clock) => RateMeter

/**
 * The options every built-in rate limiter accepts, whatever its kind.
 *
 * The record is the same for three of the four kinds, so a caller can switch
 * algorithm by changing the factory alone. Quantities are exact: a
 * construction whose largest intermediate product would exceed
 * `Number.MAX_SAFE_INTEGER` is rejected rather than approximated.
 */
export interface RateLimiterOptions {
  /**
   * The most weight one instant can admit from a fresh state. A positive safe
   * integer.
   */
  readonly capacity: number
  /**
   * The width of the kind's trailing window, in the milliseconds of
   * {@link clock}. A positive safe integer.
   */
  readonly windowDuration: number
  /** The time source the meter reads through, injected so a test replays every decision. */
  readonly clock: Clock
}

/** The options a `token-bucket` accepts: {@link RateLimiterOptions} plus the weight it regains. */
export interface TokenBucketOptions extends RateLimiterOptions {
  /**
   * The weight the bucket regains over one {@link RateLimiterOptions.windowDuration}.
   * A positive safe integer; a steady trickle of requests settles at one
   * `refillAmount` per window.
   */
  readonly refillAmount: number
}

/** One options row per kind, so a generic caller keeps the kind and its options related. */
export type RateLimiterParametersByKind = {
  readonly 'fixed-window': RateLimiterOptions
  readonly 'sliding-window-log': RateLimiterOptions
  readonly 'sliding-window-counter': RateLimiterOptions
  readonly 'token-bucket': TokenBucketOptions
}

/** Build the meter of one kind, from that kind's row of {@link RateLimiterParametersByKind}. */
export type RateLimiterFactory<Kind extends RateLimiterKind = RateLimiterKind> = (
  options: RateLimiterParametersByKind[Kind],
) => RateMeter
