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
import type { Demo, DemoResult, RangeInput } from '../../scripts/demos/types'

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

  const peaks = replays.map(({ kind, admitted }) => ({ kind, peak: peak(admitted) }))
  const waits = replays.map(({ kind, last }) => ({ kind, wait: last.outcome === 'denied' ? last.retryAfter : 0 }))
  const peakTop = Math.ceil(Math.max(2 * capacity, ...peaks.map(({ peak: value }) => value)) / capacity) * capacity
  const waitStep = Math.max(100, Math.ceil(Math.max(0, ...waits.map(({ wait }) => wait)) / 400) * 100)

  return {
    summary: [
      `On the ${schedule} schedule with a capacity of ${capacity}, the four kinds admit ${replays
        .map(({ admitted }) => admitted.reduce((weight, admission) => weight + admission.weight, 0))
        .join(' / ')} units.`,
      `The most any one trailing window holds is ${peaks
        .map(({ kind, peak: value }) => `${value} (${kind}, bound ${bounds[kind]})`)
        .join(', ')}.`,
      leastWait === undefined
        ? 'Every kind still admits another unit at the end of this schedule.'
        : `${leastWait.kind} denies it for ${leastWait.retryAfter} ms, exactly: a take there ${leastWait.onTime ? 'succeeds' : 'still fails'} and one millisecond earlier ${leastWait.early ? 'succeeds' : 'fails'}.`,
    ],
    figures: [
      {
        id: 'admission-bounds',
        title: `${schedule} arrivals, capacity ${capacity}`,
        highlight: 'sliding-window-log',
        metrics: [
          { title: 'Most weight in a window', unit: 'weight units', ticks: [0, capacity, peakTop] },
          {
            title: 'Least wait a denial names',
            unit: 'milliseconds',
            ticks: [0, waitStep, waitStep * 2, waitStep * 3, waitStep * 4],
          },
        ],
        rows: KINDS.map((kind, index) => ({
          method: kind,
          values: [
            { value: peaks[index]?.peak ?? 0, label: `${peaks[index]?.peak ?? 0}` },
            {
              value: waits[index]?.wait ?? 0,
              label: (waits[index]?.wait ?? 0) === 0 ? 'still admits' : `${waits[index]?.wait} ms`,
            },
          ] as const,
        })),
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
