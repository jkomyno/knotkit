import { __RATE_LIMITER_LAYOUTS, RATE_LIMITER_KINDS, type RateLimiterKind, type RateMeter } from 'knotkit/rate-limit'
import { splitmix32 } from 'knotkit/prng'
import { type Arrival, arrivalSchedules, type ArrivalScheduleKind, scriptedClock } from 'knotkit/testing'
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

interface Replay {
  readonly admitted: readonly Arrival[]
  readonly last: ReturnType<RateMeter['take']>
  readonly now: number
}

/**
 * Replay the schedule through one kind, then ask once more for a single unit at
 * `probeAt` — the last arrival's instant by default.
 */
function replay(kind: RateLimiterKind, arrivals: readonly Arrival[], capacity: number, probeAt?: number): Replay {
  const time = scriptedClock()
  const meter = __RATE_LIMITER_LAYOUTS[kind]({
    capacity,
    windowDuration: WINDOW_DURATION,
    refillAmount: capacity,
    clock: time.clock,
  })
  const admitted: Arrival[] = []

  for (const arrival of arrivals) {
    time.set(arrival.at)

    if (meter.take(arrival.weight).outcome === 'allowed') {
      admitted.push(arrival)
    }
  }

  const now = probeAt ?? arrivals.at(-1)?.at ?? 0

  time.set(now)

  return { admitted, last: meter.take(1), now }
}

/** The most weight any trailing window of `windowDuration` that ends at an admission holds. */
function peakTrailingWeight(admitted: readonly Arrival[]): number {
  let peak = 0
  let held = 0
  let head = 0

  for (const admission of admitted) {
    held += admission.weight

    while ((admitted[head]?.at ?? 0) <= admission.at - WINDOW_DURATION) {
      held -= admitted[head]?.weight ?? 0
      head += 1
    }

    peak = Math.max(peak, held)
  }

  return peak
}

function build(capacity: number, schedule: ArrivalScheduleKind): DemoResult {
  const arrivals = arrivalSchedules({
    source: splitmix32(20_261_123),
    capacity,
    windowDuration: WINDOW_DURATION,
    count: COUNT,
  })[schedule]
  const replays = RATE_LIMITER_KINDS.map((kind) => ({ kind, ...replay(kind, arrivals, capacity) }))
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

  const rows = replays.map(({ kind, admitted, last }) => ({
    kind,
    peak: peakTrailingWeight(admitted),
    wait: last.outcome === 'denied' ? last.retryAfter : 0,
  }))
  const peakTop = Math.ceil(Math.max(2 * capacity, ...rows.map(({ peak }) => peak)) / capacity) * capacity
  const waitStep = Math.max(100, Math.ceil(Math.max(0, ...rows.map(({ wait }) => wait)) / 400) * 100)

  return {
    summary: [
      `On the ${schedule} schedule with a capacity of ${capacity}, the four kinds admit ${replays
        .map(({ admitted }) => admitted.reduce((weight, admission) => weight + admission.weight, 0))
        .join(' / ')} units.`,
      `The most any one trailing window holds is ${rows
        .map(({ kind, peak }) => `${peak} (${kind}, bound ${bounds[kind]})`)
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
            title: 'Wait a denial reports',
            unit: 'milliseconds',
            ticks: [0, waitStep, waitStep * 2, waitStep * 3, waitStep * 4],
          },
        ],
        rows: rows.map(({ kind, peak, wait }) => ({
          method: kind,
          values: [
            { value: peak, label: `${peak}` },
            { value: wait, label: wait === 0 ? 'still admits' : `${wait} ms` },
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
  choices: SCHEDULES.map(({ value, label }) => ({ label, build: () => build(capacityInput.value, value) })),
}
