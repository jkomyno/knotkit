import { describe, expect, it } from 'bun:test'
import { pairedInterval, performanceConclusion, selectDraftLength, summarizeLatency } from '../../analysis/statistics'
import { parseTrace } from '../../src/trace'
import { assistedTrace, targetTrace, traceExpectation } from '../support/traces'

interface PairOptions {
  readonly promptId: string
  readonly stratum: string
  readonly seed: number
  readonly baselineMs: number
  readonly ratio: number
  readonly draftLength?: number
}

function countersFor(draftLength: number) {
  const { counters } = assistedTrace.diagnostic

  if (draftLength <= 2) {
    return counters
  }

  return { ...counters, rounds: [{ proposed: 3, accepted: 1, emitted: 2 }, counters.rounds[1]], draftForwardCalls: 4 }
}

function pair({ promptId, stratum, seed, baselineMs, ratio, draftLength = 2 }: PairOptions) {
  return [
    { fixtureRow: targetTrace, length: 0, elapsedMs: baselineMs, counters: targetTrace.diagnostic.counters },
    {
      fixtureRow: assistedTrace,
      length: draftLength,
      elapsedMs: baselineMs * ratio,
      counters: countersFor(draftLength),
    },
  ].map(({ fixtureRow, length, elapsedMs, counters }, order) => {
    const expected = traceExpectation({ ...fixtureRow, promptId, stratum, seed, order, draftLength: length })

    return parseTrace(
      {
        ...fixtureRow,
        ...expected,
        id: `${promptId}/${seed}/${length}`,
        controls: { ...fixtureRow.controls, draftLength: length },
        primary: { ...fixtureRow.primary, elapsedMs },
        diagnostic: { ...fixtureRow.diagnostic, counters },
      },
      expected,
    )
  })
}

describe('selectDraftLength', () => {
  it('ranks median paired ratios and favors the shorter length on ties', () => {
    const rows = [
      ...pair({ promptId: 'a', stratum: 'prose', seed: 1729, baselineMs: 8, ratio: 0.5 }),
      ...pair({ promptId: 'b', stratum: 'math', seed: 1729, baselineMs: 16, ratio: 0.75 }),
      ...pair({ promptId: 'c', stratum: 'code', seed: 1729, baselineMs: 32, ratio: 0.5, draftLength: 4 }),
      ...pair({ promptId: 'd', stratum: 'math', seed: 1729, baselineMs: 64, ratio: 0.75, draftLength: 4 }),
      ...pair({ promptId: 'e', stratum: 'code', seed: 1729, baselineMs: 32, ratio: 0.75, draftLength: 6 }),
      ...pair({ promptId: 'f', stratum: 'prose', seed: 1729, baselineMs: 64, ratio: 1, draftLength: 6 }),
    ]

    expect(selectDraftLength(rows, [6, 4, 2])).toBe(2)
  })
})

describe('pairedInterval', () => {
  it('keeps all seeds of a prompt together and preserves the strata', () => {
    const rows = [
      ...pair({ promptId: 'a', stratum: 'prose', seed: 1729, baselineMs: 8, ratio: 1.25 }),
      ...pair({ promptId: 'a', stratum: 'prose', seed: 2718, baselineMs: 16, ratio: 0.125 }),
      ...pair({ promptId: 'c', stratum: 'math', seed: 1729, baselineMs: 64, ratio: 1.875 }),
      ...pair({ promptId: 'c', stratum: 'math', seed: 2718, baselineMs: 128, ratio: 1.375 }),
    ]

    expect(pairedInterval(rows, 2, 94219, 512)).toEqual({
      improvement: -0.3125,
      lower95: -0.3125,
      upper95: -0.3125,
    })
  })
})

describe('performanceConclusion', () => {
  it.each([
    [0.05, 0.2, 'practical-improvement'],
    [-0.1, 0.049, 'practical-shortfall'],
    [0, 0.05, 'inconclusive'],
  ] as const)('classifies interval [%s, %s]', (lower95, upper95, expected) => {
    expect(performanceConclusion({ improvement: 0.05, lower95, upper95 }, 0.05)).toBe(expected)
  })
})

describe('summarizeLatency', () => {
  it('pools latency across prompts, aggregates throughput, and reports diagnostic overhead', () => {
    const rows = [
      ...pair({ promptId: 'a', stratum: 'prose', seed: 1729, baselineMs: 8, ratio: 0.5 }),
      ...pair({ promptId: 'b', stratum: 'math', seed: 1729, baselineMs: 16, ratio: 0.75 }),
    ]
    const [, assisted] = summarizeLatency(rows, [2])

    expect(assisted).toMatchObject({
      draftLength: 2,
      trials: 2,
      p50Ms: 8,
      tokensPerSecond: 500,
      peakAllocatedBytes: 1200,
      proposed: 6,
      accepted: 4,
      targetForwardCalls: 4,
      draftForwardCalls: 6,
      medianDiagnosticOverheadMs: 2,
    })
    expect(assisted.p95Ms).toBeCloseTo(11.6)
    expect(assisted.acceptanceRate).toBeCloseTo(2 / 3)
  })
})
