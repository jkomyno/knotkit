import { splitmix32 } from 'knotkit/prng'
import { captureError, scriptedClock } from 'knotkit/testing'
import { fixedWindowRateLimiter, type RateMeter } from 'knotkit/rate-limit'
import {
  CLIENT_DECIDER_PRESETS,
  type ClientDeciderKind,
  PER_CLIENT_RATE_LIMIT_ERROR_CODES,
  PerClientRateLimitInvalidInputError,
  type PresetParameterValues,
  PresetParameters,
  type TraceArrival,
  replayTrace,
  trailingWindowBounds,
} from 'src'

/** A checked parameter record: capacity four, a one-second window, a refill of two, room for eight clients. */
const parameters = PresetParameters.make({
  capacity: 4,
  windowDuration: 1_000,
  refillAmount: 2,
  maxKeyCount: 8,
})

/** One client spending its whole capacity on each side of a window boundary. */
const acrossBoundary: readonly TraceArrival[] = [
  { at: 999, key: 'a', weight: 4 },
  { at: 1_000, key: 'a', weight: 4 },
]

function peakOf(kind: ClientDeciderKind, trace: readonly TraceArrival[], record = parameters): number {
  const time = scriptedClock()
  return replayTrace(trace, CLIENT_DECIDER_PRESETS[kind](record, time.clock), time, record).peakAdmittedWeight
}

it('exports the concrete package error class', () => {
  expect(typeof PerClientRateLimitInvalidInputError).toBe('function')
  expect(PER_CLIENT_RATE_LIMIT_ERROR_CODES).toEqual(['INVALID_PARAMETERS'])
})

it('rejects parameters outside their bound at construction', () => {
  expect(parameters.capacity).toBe(4)

  const rejected: readonly PresetParameterValues[] = [
    { capacity: 0, windowDuration: 1_000, refillAmount: 2, maxKeyCount: 8 },
    { capacity: 4, windowDuration: -1, refillAmount: 2, maxKeyCount: 8 },
    { capacity: 4, windowDuration: 1_000, refillAmount: 1.5, maxKeyCount: 8 },
    { capacity: 4, windowDuration: 1_000, refillAmount: 2, maxKeyCount: Number.MAX_SAFE_INTEGER + 1 },
  ]

  for (const values of rejected) {
    const error = captureError(() => PresetParameters.make(values))
    expect(error).toBeInstanceOf(PerClientRateLimitInvalidInputError)
    expect(error).toMatchObject({ moduleName: '@knotkit/problem-per-client-rate-limit', code: 'INVALID_PARAMETERS' })
  }
})

it('reports the weight each kind admits across one boundary', () => {
  expect(peakOf('fixed-window', acrossBoundary)).toBe(8)
  expect(peakOf('sliding-window-counter', acrossBoundary)).toBe(4)
  expect(peakOf('sliding-window-log', acrossBoundary)).toBe(4)
  expect(peakOf('token-bucket', acrossBoundary)).toBe(4)
  expect(peakOf('map-fixed-window', acrossBoundary)).toBe(8)
})

it('counts no two admissions exactly one window apart in the same window', () => {
  // The window `(end − 1000, end]` holds the admission at 1000 but not the one at 0,
  // so no window of that width holds both — even though the fixed window admits both,
  // one on each side of the grid boundary.
  const spaced: readonly TraceArrival[] = [
    { at: 0, key: 'a', weight: 3 },
    { at: 1_000, key: 'a', weight: 3 },
  ]

  expect(peakOf('sliding-window-log', spaced)).toBe(3)
  expect(peakOf('fixed-window', spaced)).toBe(3)
  expect(peakOf('map-fixed-window', spaced)).toBe(3)
})

it('refuses a client the table has no room for, and admits no weight for it', () => {
  const crowded = PresetParameters.make({ capacity: 4, windowDuration: 1_000, refillAmount: 2, maxKeyCount: 1 })
  const trace: readonly TraceArrival[] = [
    { at: 100, key: 'a', weight: 1 },
    { at: 200, key: 'b', weight: 1 },
  ]
  const time = scriptedClock()
  const summary = replayTrace(trace, CLIENT_DECIDER_PRESETS['fixed-window'](crowded, time.clock), time, crowded)

  expect(summary.outcomes).toMatchObject({ allowed: 1, refused: 1, untracked: 0 })
  expect(summary.clients).toBe(1)
  expect(summary.peakAdmittedWeight).toBe(1)
})

it('states the documented trailing-window bound of every preset', () => {
  expect(trailingWindowBounds(parameters)).toEqual({
    'fixed-window': 8,
    'sliding-window-log': 4,
    'sliding-window-counter': 8,
    'token-bucket': 6,
    'map-fixed-window': 8,
  })
})

it('decides what an independent map of fixed-window meters decides, arrival for arrival', () => {
  const random = splitmix32(20261119)
  const keys = ['a', 'b', 'c']

  for (let run = 0; run < 200; run += 1) {
    const trace = Array.from({ length: 60 }, (): TraceArrival => {
      return {
        at: Math.floor(random() * 5_000),
        key: keys[Math.floor(random() * keys.length)],
        weight: 1 + Math.floor(random() * 6),
      }
    }).toSorted((left, right) => left.at - right.at || left.key.localeCompare(right.key))

    const time = scriptedClock()
    const held = CLIENT_DECIDER_PRESETS['fixed-window'](parameters, time.clock)
    const handWritten = CLIENT_DECIDER_PRESETS['map-fixed-window'](parameters, time.clock)
    const oracle = new Map<string, RateMeter>()

    for (const arrival of trace) {
      time.set(arrival.at)
      let meter = oracle.get(arrival.key)

      if (meter === undefined) {
        meter = fixedWindowRateLimiter({ capacity: 4, windowDuration: 1_000, clock: time.clock })
        oracle.set(arrival.key, meter)
      }

      const decision = meter.take(arrival.weight)
      const expected =
        decision.outcome === 'allowed' ? 'allowed' : decision.outcome === 'denied' ? 'denied' : 'never-fits'

      expect(held.take(arrival.key, arrival.weight)).toBe(expected)
      expect(handWritten.take(arrival.key, arrival.weight)).toBe(expected)
    }

    expect(held.size).toBe(oracle.size)
    expect(handWritten.size).toBe(oracle.size)
  }
})
