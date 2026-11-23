import {
  fixedWindowRateLimiter,
  type RateLimiterKind,
  type RateMeter,
  slidingWindowCounterRateLimiter,
  slidingWindowLogRateLimiter,
  tokenBucketRateLimiter,
} from 'knotkit/rate-limit'
import { splitmix32 } from 'knotkit/prng'
import { arrivalSchedules, type ArrivalScheduleKind, scriptedClock } from 'knotkit/testing'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, Plot, RangeInput } from '../../scripts/demos/types'

const WINDOW_DURATION = 1_000
const COUNT = 32

const capacityInput: RangeInput = {
  kind: 'range',
  id: 'capacity',
  label: 'Capacity',
  min: 4,
  max: 32,
  step: 4,
  value: 8,
}

const SCHEDULES: readonly { readonly value: ArrivalScheduleKind; readonly label: string }[] = [
  { value: 'boundary-burst', label: 'Burst across a boundary' },
  { value: 'end-of-previous-window', label: 'Whole capacity at the window end' },
  { value: 'smooth', label: 'Smooth arrivals' },
  { value: 'poisson', label: 'Poisson arrivals' },
]

const KINDS: readonly RateLimiterKind[] = [
  'fixed-window',
  'sliding-window-log',
  'sliding-window-counter',
  'token-bucket',
]

interface Admission {
  readonly at: number
  readonly weight: number
}

interface Replay {
  readonly admitted: readonly Admission[]
  readonly last: ReturnType<RateMeter['take']>
  readonly now: number
}

function meterOf(kind: RateLimiterKind, capacity: number, clock: () => number): RateMeter {
  const options = { capacity, windowDuration: WINDOW_DURATION, clock }

  if (kind === 'token-bucket') {
    return tokenBucketRateLimiter({ ...options, refillAmount: capacity })
  }

  if (kind === 'fixed-window') {
    return fixedWindowRateLimiter(options)
  }

  if (kind === 'sliding-window-log') {
    return slidingWindowLogRateLimiter(options)
  }

  return slidingWindowCounterRateLimiter(options)
}

/**
 * Replay the schedule through one kind, then ask once more for a single unit at
 * `probeAt` — the last arrival's instant by default.
 */
function replay(
  kind: RateLimiterKind,
  arrivals: readonly { readonly at: number; readonly weight: number }[],
  capacity: number,
  probeAt?: number,
): Replay {
  const time = scriptedClock()
  const meter = meterOf(kind, capacity, time.clock)
  const admitted: Admission[] = []

  for (const arrival of arrivals) {
    time.set(arrival.at)

    if (meter.take(arrival.weight).outcome === 'allowed') {
      admitted.push({ at: arrival.at, weight: arrival.weight })
    }
  }

  const now = probeAt ?? arrivals.at(-1)?.at ?? 0
  time.set(now)

  return { admitted, last: meter.take(1), now }
}

/** The weight each admission shares with the trailing window of `windowDuration` that ends at it. */
function trailingWeight(admitted: readonly Admission[]): {
  readonly at: readonly number[]
  readonly weight: readonly number[]
} {
  const at: number[] = []
  const weight: number[] = []
  let head = 0
  let held = 0

  for (const admission of admitted) {
    held += admission.weight

    while (head < admitted.length && (admitted[head]?.at ?? 0) <= admission.at - WINDOW_DURATION) {
      held -= admitted[head]?.weight ?? 0
      head += 1
    }

    at.push(admission.at)
    weight.push(held)
  }

  return { at, weight }
}

function cumulative(admitted: readonly Admission[]): {
  readonly at: readonly number[]
  readonly weight: readonly number[]
} {
  const at: number[] = []
  const weight: number[] = []
  let total = 0

  for (const admission of admitted) {
    total += admission.weight
    at.push(admission.at)
    weight.push(total)
  }

  return { at, weight }
}

function peak(admitted: readonly Admission[]): number {
  return Math.max(0, ...trailingWeight(admitted).weight)
}

function build(capacity: number, schedule: ArrivalScheduleKind): DemoResult {
  const arrivals = arrivalSchedules({
    source: splitmix32(20_261_123),
    capacity,
    windowDuration: WINDOW_DURATION,
    count: COUNT,
  })[schedule]

  const replays = KINDS.map((kind) => ({ kind, ...replay(kind, arrivals, capacity) }))
  const bounds: Readonly<Record<RateLimiterKind, string>> = {
    'fixed-window': `${2 * capacity}`,
    'sliding-window-log': `${capacity}`,
    'sliding-window-counter': `up to ${2 * capacity}`,
    'token-bucket': `up to ${2 * capacity}`,
  }

  const denied = replays.find(({ last }) => last.outcome === 'denied')
  let leastWait:
    | { readonly kind: RateLimiterKind; readonly retryAfter: number; readonly onTime: boolean; readonly early: boolean }
    | undefined

  if (denied !== undefined && denied.last.outcome === 'denied') {
    const { kind, now } = denied
    const { retryAfter } = denied.last
    // The same take at the named instant must succeed, and one millisecond
    // earlier must not: that is what "least" means, checked on a fresh replay.
    const onTime = replay(kind, arrivals, capacity, now + retryAfter).last.outcome
    const early = replay(kind, arrivals, capacity, now + retryAfter - 1).last.outcome

    leastWait = { kind, retryAfter, onTime: onTime === 'allowed', early: early === 'allowed' }
  }

  const series = (
    valuesOf: (admitted: readonly Admission[]) => {
      readonly at: readonly number[]
      readonly weight: readonly number[]
    },
  ): Plot['series'] =>
    replays.map(({ kind, admitted }, colorIndex) => ({
      label: kind,
      kind: 'step' as const,
      colorIndex,
      x: valuesOf(admitted).at,
      y: valuesOf(admitted).weight,
    }))

  const highest = Math.max(capacity, ...replays.map(({ admitted }) => peak(admitted)))
  const ceiling = Math.max(2 * capacity, highest)

  return {
    summary: [
      `On the ${schedule} schedule with a capacity of ${capacity}, the four kinds admit ${replays
        .map(({ admitted }) => admitted.reduce((weight, admission) => weight + admission.weight, 0))
        .join(' / ')} units.`,
      `The most any one trailing window holds is ${replays
        .map(({ kind, admitted }) => `${peak(admitted)} (${kind}, bound ${bounds[kind]})`)
        .join(', ')}.`,
      leastWait === undefined
        ? 'Every kind still admits another unit at the end of this schedule.'
        : `${leastWait.kind} denies it for ${leastWait.retryAfter} ms, exactly: a take there ${leastWait.onTime ? 'succeeds' : 'still fails'} and one millisecond earlier ${leastWait.early ? 'succeeds' : 'fails'}.`,
    ],
    figures: [
      {
        id: 'trailing-window',
        plots: [
          {
            title: `Weight held by the trailing window ending at each admission (capacity ${capacity})`,
            xLabel: 'Time (ms)',
            yLabel: 'Weight in the trailing window',
            series: series(trailingWeight),
            references: [
              { axis: 'y', value: capacity, label: `Capacity ${capacity}: the log's promise` },
              { axis: 'y', value: 2 * capacity, label: `2 x capacity: the fixed window's worst case` },
            ],
            xTicks: [0, 1_000, 2_000].map((value) => ({ value, label: `${value / 1_000} s` })),
            yLimits: [0, ceiling + Math.ceil(ceiling / 8)],
          },
          {
            title: `Weight admitted so far, by ${schedule} arrivals`,
            xLabel: 'Time (ms)',
            yLabel: 'Weight admitted',
            series: series(cumulative),
            xTicks: [0, 1_000, 2_000].map((value) => ({ value, label: `${value / 1_000} s` })),
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'What each rate limiter admits in a trailing window',
  context:
    'Four algorithms promise different worst cases. The same arrivals show which one holds a trailing window to the capacity, and which lets a boundary burst through.',
  inputs: [capacityInput],
  build: (values) => build(readRange(capacityInput, values), 'boundary-burst'),
  choices: SCHEDULES.map(({ value, label }) => ({ label, build: () => build(8, value) })),
}
