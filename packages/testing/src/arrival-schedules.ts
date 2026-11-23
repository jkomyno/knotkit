/** One arrival: the instant it lands on, and the weight it spends. */
export interface Arrival {
  /** Whole-millisecond instant on the schedule's scale. */
  readonly at: number
  /** The weight this arrival spends; every corpus below spends a positive integer no larger than `capacity`. */
  readonly weight: number
}

/** What an arrival schedule needs to be reproducible: the window it describes and a fraction source to draw from. */
export interface ArrivalScheduleOptions {
  /** A fraction in `[0, 1)`, the shape every Knotkit sampler accepts. Drawn from by `poisson` only. */
  readonly source: () => number
  /** The most weight one instant can admit; every arrival's weight is at most this. */
  readonly capacity: number
  /** The width of the trailing window, in the clock's milliseconds. */
  readonly windowDuration: number
  /**
   * How many arrivals `smooth` and `poisson` carry. Keep it at most
   * `windowDuration`: `smooth` spaces its arrivals one millisecond apart at
   * best, so a larger count repeats instants instead of ascending.
   */
  readonly count: number
}

/** The traffic shapes a time-based suite drives a meter or a cache with. */
export type ArrivalScheduleKind = 'smooth' | 'poisson' | 'boundary-burst' | 'end-of-previous-window'

/** One ascending arrival list per {@link ArrivalScheduleKind}. */
export type ArrivalSchedules = Readonly<Record<ArrivalScheduleKind, readonly Arrival[]>>

/**
 * Build the arrival corpus a time-based suite replays: four named traffic shapes
 * over one window, drawn from the caller's own fraction source.
 *
 * A window boundary is where a rate limit or a cache is wrong if it is wrong at
 * all, and every suite inventing its own traffic asserts a different thing about
 * it. These four shapes are the corpus instead: `smooth` spreads the load so a
 * `refillAmount` can be checked against a straight line, `poisson` is the
 * ordinary arrival process whose gaps an exponential draw produces, and the two
 * fixed shapes spend the whole capacity on the millisecond before the boundary:
 * `boundary-burst` on both sides of it, `end-of-previous-window` on the boundary
 * itself and then one unit on every millisecond after, which is the worst case a
 * sliding-window counter documents. Determinism is the contract: the same source
 * and options rebuild the same corpus, so a failure is a failure of the code
 * under test.
 *
 * Every schedule is ascending while `count` is at most `windowDuration` (which is
 * what keeps `smooth`'s spacing at one millisecond or more), every instant is a
 * whole millisecond, and every weight is a positive integer no larger than
 * `capacity`. Only `poisson` reads `source`; the other three ignore it, so their
 * output is fixed.
 *
 * @param options - The window to describe, the capacity to bound, the arrival
 * count, and the source the random shapes draw from.
 *
 * @example
 * ```ts
 * import { arrivalSchedules, scriptedRandomSource } from 'knotkit/testing'
 *
 * const schedules = arrivalSchedules({
 *   source: scriptedRandomSource([0x8000_0000]).source,
 *   capacity: 4,
 *   windowDuration: 1_000,
 *   count: 4,
 * })
 *
 * schedules.smooth // [{ at: 0, weight: 1 }, { at: 250, weight: 1 }, { at: 500, weight: 1 }, { at: 750, weight: 1 }]
 * schedules['end-of-previous-window'][0] // { at: 999, weight: 4 }
 * ```
 */
export function arrivalSchedules(options: ArrivalScheduleOptions): ArrivalSchedules {
  const { source, capacity, windowDuration, count } = options

  return Object.freeze({
    smooth: Object.freeze(smoothArrivals(windowDuration, count)),
    poisson: Object.freeze(poissonArrivals(source, capacity, windowDuration, count)),
    'boundary-burst': Object.freeze(boundaryBurstArrivals(capacity, windowDuration)),
    'end-of-previous-window': Object.freeze(endOfPreviousWindowArrivals(capacity, windowDuration)),
  })
}

/** `count` unit arrivals, one per equal slice of the window, so a refill amount can be checked against a straight line. */
function smoothArrivals(windowDuration: number, count: number): Arrival[] {
  const arrivals: Arrival[] = []

  for (let index = 0; index < count; index += 1) {
    arrivals.push({ at: Math.floor((index * windowDuration) / count), weight: 1 })
  }

  return arrivals
}

/**
 * `count` unit arrivals with exponential gaps of mean `windowDuration / capacity`,
 * the first one at instant `0` and each later one a drawn gap after the previous.
 * The gap is floored and held at one millisecond so the instants stay strictly
 * increasing whatever the source returns.
 */
function poissonArrivals(source: () => number, capacity: number, windowDuration: number, count: number): Arrival[] {
  const meanGap = windowDuration / capacity
  const arrivals: Arrival[] = []
  let at = 0

  for (let index = 0; index < count; index += 1) {
    if (index > 0) {
      at += Math.max(1, Math.floor(-Math.log(1 - source()) * meanGap))
    }

    arrivals.push({ at, weight: 1 })
  }

  return arrivals
}

/** The whole capacity on the last millisecond before the boundary, and again on the boundary itself. */
function boundaryBurstArrivals(capacity: number, windowDuration: number): Arrival[] {
  return [
    { at: windowDuration - 1, weight: capacity },
    { at: windowDuration, weight: capacity },
  ]
}

/** The whole capacity on the last millisecond before the boundary, then a unit arrival on every millisecond after it. */
function endOfPreviousWindowArrivals(capacity: number, windowDuration: number): Arrival[] {
  const arrivals: Arrival[] = [{ at: windowDuration - 1, weight: capacity }]

  for (let index = 0; index < windowDuration; index += 1) {
    arrivals.push({ at: windowDuration + index, weight: 1 })
  }

  return arrivals
}
