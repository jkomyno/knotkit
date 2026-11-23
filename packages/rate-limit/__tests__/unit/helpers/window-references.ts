import type { Clock } from 'knotkit/cache'
import type { RateLimitDecision, RateMeter } from '../../../src'
import { type Admission, weightInGridWindow, weightInWindow } from './exact-log'

/** Whether `weight` fits at `at`, given the admissions recorded so far and no other traffic. */
type Fits = (admissions: readonly Admission[], at: number, weight: number) => boolean

/**
 * A rate-limit oracle written from its promise rather than from the shipped encoding.
 *
 * Each kind's rule is reduced to the one question it answers — does `weight` fit at this
 * reading — and every other member is derived from that: a take appends an admission, a
 * denial reports the least whole wait that flips the answer, and the fresh instant is the
 * first reading at which the state no longer matters. The weight a trailing or anchored
 * window holds is counted from the admissions themselves by `exact-log`, never by replaying
 * a meter's arithmetic, so an error in a meter is unlikely to be the same error here.
 */
export interface WindowReference {
  /** The least whole millisecond after which `weight` fits, found by scanning the rule. Never called when it fits. */
  readonly leastWait: (now: number, weight: number) => number
  /**
   * The decision {@link take} would report at `now`, spending nothing.
   */
  readonly peek: (now: number, weight: number) => RateLimitDecision
  /**
   * The instant at or after `now` at which this reference's state equals a fresh one's.
   */
  readonly freshAt: (now: number) => number
  /**
   * Spend `weight` at `now`, or report why it does not fit. `now` must not go backwards.
   */
  readonly take: (now: number, weight: number) => RateLimitDecision
}

function windowReference(
  capacity: number,
  windowDuration: number,
  fits: Fits,
  fresh: (admissions: readonly Admission[], now: number) => number,
): WindowReference {
  const admissions: Admission[] = []
  const maxWait = capacity * windowDuration

  const leastWait = (now: number, weight: number): number => {
    for (let wait = 1; wait <= maxWait; wait++) {
      if (fits(admissions, now + wait, weight)) {
        return wait
      }
    }

    throw new Error(`no wait within ${maxWait} admits ${weight} at ${now}`)
  }

  const decide = (now: number, weight: number, spend: boolean): RateLimitDecision => {
    if (weight > capacity) {
      return { outcome: 'never-fits' }
    }

    if (fits(admissions, now, weight)) {
      if (spend) {
        admissions.push({ at: now, weight })
      }

      return { outcome: 'allowed' }
    }

    return { outcome: 'denied', retryAfter: leastWait(now, weight) }
  }

  return Object.freeze({
    leastWait,
    peek: (now: number, weight: number) => decide(now, weight, false),
    freshAt: (now: number) => fresh(admissions, now),
    take: (now: number, weight: number) => decide(now, weight, true),
  })
}

/**
 * A fixed-window counter: a take fits when the anchored window it lands in, `[start, start + windowDuration)`,
 * still holds less than `capacity` weight. The promise is exactly that grid, so up to `2 × capacity` may be
 * admitted inside one trailing window of the same width, one full allowance on each side of a boundary.
 */
export function referenceFixedWindow(capacity: number, windowDuration: number): WindowReference {
  return windowReference(
    capacity,
    windowDuration,
    (admissions, at, weight) =>
      weightInGridWindow(admissions, Math.floor(at / windowDuration) * windowDuration, windowDuration) + weight <=
      capacity,
    (admissions, now) => {
      const start = Math.floor(now / windowDuration) * windowDuration

      return weightInGridWindow(admissions, start, windowDuration) === 0 ? now : start + windowDuration
    },
  )
}

/**
 * A sliding-window log: a take fits when the weight the half-open trailing window `(at - windowDuration, at]`
 * holds leaves room, so no window of that width admits more than `capacity`.
 */
export function referenceSlidingWindowLog(capacity: number, windowDuration: number): WindowReference {
  return windowReference(
    capacity,
    windowDuration,
    (admissions, at, weight) => weightInWindow(admissions, at, windowDuration) + weight <= capacity,
    (admissions, now) => {
      const held = admissions.filter((admission) => admission.at > now - windowDuration)

      return held.length === 0 ? now : Math.min(...held.map((admission) => admission.at)) + windowDuration
    },
  )
}

/**
 * A two-window counter: a take fits when the previous anchored window's weight, spread evenly over that window
 * and weighted by the part of it still inside the trailing window, leaves room. The two counters are read from
 * the admissions' grid weights instead of being maintained.
 */
export function referenceTwoWindowCounter(capacity: number, windowDuration: number): WindowReference {
  return windowReference(
    capacity,
    windowDuration,
    (admissions, at, weight) => {
      const index = Math.floor(at / windowDuration)
      const current = weightInGridWindow(admissions, index * windowDuration, windowDuration)
      const previous = index === 0 ? 0 : weightInGridWindow(admissions, (index - 1) * windowDuration, windowDuration)
      const elapsed = at - index * windowDuration

      return previous * (windowDuration - elapsed) + (current + weight) * windowDuration <= capacity * windowDuration
    },
    (admissions, now) => {
      const index = Math.floor(now / windowDuration)
      const current = weightInGridWindow(admissions, index * windowDuration, windowDuration)
      const previous = index === 0 ? 0 : weightInGridWindow(admissions, (index - 1) * windowDuration, windowDuration)

      return current === 0 && previous === 0 ? now : (index + 2) * windowDuration
    },
  )
}

/**
 * The meter a keyed table builds per key, as the unbounded reference table holds it: a fixed-window counter that
 * reads the shared clock, so forgetting a fresh key cannot change a later decision.
 */
export function referenceFixedWindowMeter(clock: Clock, capacity: number, windowDuration: number): RateMeter {
  const reference = referenceFixedWindow(capacity, windowDuration)

  return Object.freeze({
    kind: 'fixed-window',
    capacity,
    take: (weight: number) => reference.take(clock(), weight),
    peek: (weight: number) => reference.peek(clock(), weight),
    freshAt: () => reference.freshAt(clock()),
  })
}
