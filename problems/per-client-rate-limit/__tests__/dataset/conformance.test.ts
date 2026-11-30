import { expect, it } from 'bun:test'
import { scriptedClock, sha256Hex } from 'knotkit/testing'
import { DECISION_OUTCOMES, type ClientDeciderFactory, replayTrace, trailingWindowBounds } from 'src'
import { floodStartAt, loadFixtures, loadTrace, parameters, presetRows } from '../support/fixtures'

const fixtures = loadFixtures()

/**
 * The most clients one preset held while the flood was arriving, replaying the
 * whole trace so the steady clients and the bursts have already filled the table.
 */
function floodPeakClients(preset: ClientDeciderFactory): number {
  const time = scriptedClock()
  const decider = preset(parameters, time.clock)

  let peak = 0

  for (const arrival of loadTrace()) {
    time.set(arrival.at)
    decider.take(arrival.key, arrival.weight)

    if (arrival.at >= floodStartAt) {
      peak = Math.max(peak, decider.size)
    }
  }

  return peak
}

it('replays the pinned trace inventory', async () => {
  expect(
    await Promise.all(
      fixtures.map(async ({ name, load }) => {
        const trace = load()

        return [name, trace.length, await sha256Hex(JSON.stringify(trace))]
      }),
    ),
  ).toEqual([['per-client', 7510, '72a88b0cd2f0fbe92385769c93e8845c3c27fe987c1a25620dd246977c8f7a07']])
})

it('holds every keyed table at its key bound while the baseline grows with every new key', () => {
  const trace = loadTrace()
  const distinctKeys = new Set(trace.map((arrival) => arrival.key)).size
  const peaks = presetRows.map(([kind, preset]) => [kind, floodPeakClients(preset)] as const)
  const overBound = peaks.filter(([kind, peak]) => kind !== 'map-fixed-window' && peak > parameters.maxKeyCount)
  const baseline = peaks.find(([kind]) => kind === 'map-fixed-window')

  expect(overBound).toEqual([])
  expect(baseline).toEqual(['map-fixed-window', distinctKeys])
})

for (const [kind, preset] of presetRows) {
  it(`admits at most the documented trailing-window weight (preset = ${kind})`, () => {
    const time = scriptedClock()
    const summary = replayTrace(loadTrace(), preset(parameters, time.clock), time, parameters)
    const decided = DECISION_OUTCOMES.reduce((total, outcome) => total + summary.outcomes[outcome], 0)

    expect(summary.kind).toBe(kind)
    expect(summary.decisions).toBe(loadTrace().length)
    expect(decided).toBe(summary.decisions)
    expect(summary.peakAdmittedWeight).toBeLessThanOrEqual(trailingWindowBounds(parameters)[kind])
  })
}
