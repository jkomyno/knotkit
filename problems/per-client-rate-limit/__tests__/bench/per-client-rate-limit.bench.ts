import { benchmarkSink, scriptedClock } from 'knotkit/testing'
import { describe, test } from 'vitest'
import { type ClientDeciderFactory, PresetParameters } from '../../src/index'
import { loadTrace, parameters, presetRows } from '../support/fixtures'

const sink = benchmarkSink()
const trace = loadTrace()
const OPTIONS = { iterations: 20, time: 0, warmupIterations: 5, warmupTime: 0 } as const

/**
 * The same parameters with room for every client the trace names, so no arrival is
 * refused for want of a meter. It separates the two costs a bounded table pays: one
 * decision against a client it already holds, and one decision that has to remember
 * a new client and forget a fresh one.
 */
const roomy: PresetParameters = PresetParameters.make({
  capacity: parameters.capacity,
  windowDuration: parameters.windowDuration,
  refillAmount: parameters.refillAmount,
  maxKeyCount: new Set(trace.map((arrival) => arrival.key)).size,
})

/**
 * The timed body: build the preset, then decide every arrival from a fresh state,
 * counting the allowances into the sink. The trace, the parameters, and the clock
 * are setup, so the body measures the decisions and the state they leave behind.
 */
function replay(rowParameters: PresetParameters, preset: ClientDeciderFactory): number {
  const time = scriptedClock()
  const decider = preset(rowParameters, time.clock)
  let allowed = 0

  for (const arrival of trace) {
    time.set(arrival.at)

    if (decider.take(arrival.key, arrival.weight) === 'allowed') {
      allowed += 1
    }
  }

  return allowed
}

describe(`Per-client rate limit (trace = pinned, arrivals = ${trace.length})`, () => {
  test(`every preset (maxKeyCount = ${parameters.maxKeyCount})`, async ({ bench }) => {
    const rows = presetRows.map(([kind, preset]) =>
      bench(kind, () => {
        sink[0] = replay(parameters, preset)
      }),
    )

    await bench.compare(...rows, OPTIONS)
  })

  test(`every preset (maxKeyCount = every client in the trace)`, async ({ bench }) => {
    const rows = presetRows.map(([kind, preset]) =>
      bench(kind, () => {
        sink[0] = replay(roomy, preset)
      }),
    )

    await bench.compare(...rows, OPTIONS)
  })
})
