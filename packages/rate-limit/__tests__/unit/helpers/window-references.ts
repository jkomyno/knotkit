import type { Clock } from 'knotkit/cache'
import type { RateLimitDecision, RateMeter } from '../../../src'
import { type Admission, weightInGridWindow, weightInWindow } from './exact-log'

type Fits = (admissions: readonly Admission[], at: number, weight: number) => boolean

export interface WindowReference {
  readonly leastWait: (now: number, weight: number) => number
  readonly peek: (now: number, weight: number) => RateLimitDecision
  readonly freshAt: (now: number) => number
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

  return {
    leastWait,
    peek: (now: number, weight: number) => decide(now, weight, false),
    freshAt: (now: number) => fresh(admissions, now),
    take: (now: number, weight: number) => decide(now, weight, true),
  }
}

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

export function referenceSlidingWindowLog(capacity: number, windowDuration: number): WindowReference {
  return windowReference(
    capacity,
    windowDuration,
    (admissions, at, weight) => weightInWindow(admissions, at, windowDuration) + weight <= capacity,
    (admissions, now) => {
      const held = admissions.filter((admission) => admission.at > now - windowDuration)

      return held.length === 0 ? now : Math.max(...held.map((admission) => admission.at)) + windowDuration
    },
  )
}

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

export function referenceFixedWindowMeter(clock: Clock, capacity: number, windowDuration: number): RateMeter {
  const reference = referenceFixedWindow(capacity, windowDuration)

  return {
    kind: 'fixed-window',
    capacity,
    take: (weight: number) => reference.take(clock(), weight),
    peek: (weight: number) => reference.peek(clock(), weight),
    freshAt: () => reference.freshAt(clock()),
  }
}
