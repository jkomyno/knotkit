import type { Clock } from 'knotkit/cache'
import { minPriorityQueue, numberOrder } from 'knotkit/heap'
import { clampClock, type ClampedClock } from './internal/clamped-clock'
import { NEVER_FITS } from './internal/decisions'
import { assertMaxKeyCount, assertWeight, assertWhenFull } from './internal/validation'
import type {
  DeniedDecision,
  KeyedTableFullChoice,
  NeverFitsDecision,
  RateLimitDecision,
  RateMeter,
  RateMeterFactory,
} from './rate-limit'

/** The request fits and its weight was spent on the key's meter. */
export interface TrackedAllowedDecision {
  readonly outcome: 'allowed'
  /** `false`, because the key's meter recorded the weight. */
  readonly untracked: false
}

/** The request fits, but the table had no room for its key, so nothing recorded its weight. */
export interface UntrackedAllowedDecision {
  readonly outcome: 'allowed'
  /** `true`, because the table admitted the request without tracking the key. */
  readonly untracked: true
}

/** The table is at its key bound with no meter it may forget, and the caller chose to refuse new keys. */
export interface RefusedDecision {
  readonly outcome: 'refused'
}

/** One decision a keyed table returns: a meter's decision, a refused one, or an untracked allowance. */
export type KeyedTableDecision =
  | TrackedAllowedDecision
  | UntrackedAllowedDecision
  | DeniedDecision
  | NeverFitsDecision
  | RefusedDecision

const TRACKED_ALLOWED: TrackedAllowedDecision = Object.freeze({ outcome: 'allowed', untracked: false })

const UNTRACKED_ALLOWED: UntrackedAllowedDecision = Object.freeze({ outcome: 'allowed', untracked: true })

const REFUSED: RefusedDecision = Object.freeze({ outcome: 'refused' })

function asTracked(decision: RateLimitDecision): KeyedTableDecision {
  return decision.outcome === 'allowed' ? TRACKED_ALLOWED : decision
}

interface Resident<K> {
  readonly key: K
  readonly meter: RateMeter
}

/** The options a keyed table needs to bound itself and to build one meter per key. */
export interface KeyedRateLimitTableOptions {
  /**
   * The most keys the table holds meters for. A positive safe integer. It
   * bounds the table's memory; it is not a limit on traffic.
   */
  readonly maxKeyCount: number
  /**
   * Build one meter for one key. The table calls it with its own clamped
   * reading, so every meter it holds shares one highest reading, and with a
   * built-in factory the meter clamps it again to no effect.
   */
  readonly meter: RateMeterFactory
  /** The time source every meter reads through. The table clamps it once, for all of them. */
  readonly clock: Clock
  /**
   * What a request from a key the table cannot hold gets: `refuse`, or
   * `allow-untracked`. Required, because neither answer is safe for every
   * server.
   */
  readonly whenFull: KeyedTableFullChoice
}

/**
 * A bounded table of rate-limit meters, one per client key.
 *
 * The table owns three things a caller would otherwise write by hand. It clamps
 * its clock once and builds every meter with that one reading, so a key it
 * forgot and rebuilt sees the time the one it replaced would have seen. It
 * tracks the instant each key's meter becomes fresh, and forgets a key only at
 * that instant, so forgetting never changes a later decision: a client that
 * comes back after being dropped gets exactly the answer the meter the table
 * dropped would have given. And when a new key arrives with no room and nothing
 * forgettable, it applies the caller's table-full choice instead of guessing.
 *
 * Any object meeting {@link RateMeter} works as the meter, so two limits per
 * client — requests per minute plus tokens per minute — are one meter that
 * peeks both and takes both only when both allow. The table reads a meter's
 * freshness report and trusts it: it cannot verify the report without running
 * the caller's algorithm again. A custom meter that reports fresh too early
 * makes the table forget a key that was still in debt, which forgives its
 * clients; the documentation of such a meter owes that sentence.
 *
 * `take` and `peek` of a held key run in O(1) expected time plus the meter's
 * own. A `take` of a new key on a full table walks the held keys whose queued
 * fresh instant has passed, O(log n) each, where n is the number of keys held.
 *
 * @example
 * ```ts
 * const time = scriptedClock()
 * const table = keyedRateLimitTable<string>({
 *   maxKeyCount: 1_000,
 *   whenFull: 'refuse',
 *   clock: time.clock,
 *   meter: (clock) => fixedWindowRateLimiter({ capacity: 10, windowDuration: 1_000, clock }),
 * })
 *
 * table.take('client-a', 1) // { outcome: 'allowed', untracked: false }
 * ```
 */
export interface KeyedRateLimitTable<in K> {
  /** The most keys the table holds meters for. */
  readonly maxKeyCount: number
  /** Number of keys held, each with its own meter. O(1). */
  readonly size: number
  /**
   * Spend `weight` against the key's meter, creating that meter when the table
   * has room or can forget a fresh key.
   *
   * A weight that can never fit is answered before the table considers its own
   * key bound, so a table too full to track a key still tells the caller the
   * request is impossible rather than admitting it untracked.
   *
   * @returns The meter's decision with `untracked: false`, a `refused`
   * decision in `refuse` mode, or an allowed decision with `untracked: true` in
   * `allow-untracked` mode.
   * @throws {RateLimitInvalidInputError} With code `INVALID_WEIGHT` when
   * `weight` is not a positive safe integer. With code `INVALID_CLOCK_READING`
   * when the injected clock returns a non-finite number. The table records
   * nothing for the request after either.
   */
  readonly take: (key: K, weight: number) => KeyedTableDecision
  /**
   * Return the decision {@link take} would return for the key, adding no key and
   * spending nothing, and never report `refused` or `untracked`: a peek records
   * nothing for any key, so the table's own key bound does not enter it.
   *
   * A key the table does not hold answers with what its own fresh meter would
   * decide, which is the decision `take` would report if the table had room.
   *
   * @throws {RateLimitInvalidInputError} With code `INVALID_WEIGHT` when
   * `weight` is not a positive safe integer, or `INVALID_CLOCK_READING` when
   * the injected clock returns a non-finite number.
   */
  readonly peek: (key: K, weight: number) => KeyedTableDecision
}

/**
 * Create a {@link KeyedRateLimitTable} over a caller-supplied meter factory.
 *
 * Choose it when the server limits many clients and must survive a flood of new
 * keys without growing with every client it has ever seen. Choose a single
 * meter instead when there is one quota and no keys: a table for one key is a
 * meter with extra steps.
 *
 * @param options - The key bound, the meter factory, the clock, and the
 * table-full choice.
 * @throws {RateLimitInvalidInputError} With code `INVALID_MAX_KEY_COUNT` when
 * `maxKeyCount` is not a positive safe integer, or `INVALID_WHEN_FULL` when
 * `whenFull` is neither `refuse` nor `allow-untracked`. A factory that rejects
 * its own options throws its own package's error from here, because the table
 * builds one meter at construction to answer for keys it does not hold.
 */
export function keyedRateLimitTable<K>(options: KeyedRateLimitTableOptions): KeyedRateLimitTable<K> {
  const maxKeyCount = assertMaxKeyCount(options.maxKeyCount)
  const whenFull = assertWhenFull(options.whenFull)

  const read: ClampedClock = clampClock(options.clock)
  const build = options.meter
  const meters = new Map<K, RateMeter>()
  const residentsByFreshLowerBound = minPriorityQueue<number, Resident<K>>(numberOrder)
  const absentKeyMeter = build(read)

  /** Forget the first held key whose meter reports it fresh, correcting each stale lower bound it passes. */
  const makeRoom = (now: number): void => {
    while (residentsByFreshLowerBound.size > 0) {
      const [lowerBound, resident] = residentsByFreshLowerBound.peekEntry()

      if (lowerBound > now) {
        return
      }

      const freshAt = resident.meter.freshAt()

      residentsByFreshLowerBound.pop()

      if (freshAt <= now) {
        meters.delete(resident.key)
        return
      }

      residentsByFreshLowerBound.push(freshAt, resident)
    }
  }

  const takeAbsent = (key: K, weight: number): KeyedTableDecision => {
    const now = read()

    if (weight > absentKeyMeter.capacity) {
      return NEVER_FITS
    }

    if (meters.size >= maxKeyCount) {
      makeRoom(now)
    }

    if (meters.size >= maxKeyCount) {
      return whenFull === 'refuse' ? REFUSED : UNTRACKED_ALLOWED
    }

    const created = build(read)
    const decision = created.take(weight)
    const freshAt = created.freshAt()

    meters.set(key, created)
    residentsByFreshLowerBound.push(freshAt, { key, meter: created })

    return asTracked(decision)
  }

  return {
    maxKeyCount,
    get size(): number {
      return meters.size
    },
    take: (key: K, weight: number): KeyedTableDecision => {
      const validated = assertWeight(weight)
      const meter = meters.get(key)

      return meter === undefined ? takeAbsent(key, validated) : asTracked(meter.take(validated))
    },
    peek: (key: K, weight: number): KeyedTableDecision => {
      const validated = assertWeight(weight)

      return asTracked((meters.get(key) ?? absentKeyMeter).peek(validated))
    },
  }
}
