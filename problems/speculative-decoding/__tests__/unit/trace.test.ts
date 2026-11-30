import { parseTrace } from 'src/trace'
import { describe, expect, it } from 'bun:test'
import { assistedTrace as assisted, targetTrace as target, traceExpectation } from '../support/traces'

describe('parseTrace', () => {
  it('validates both fixed-length methods and the shortened final proposal', () => {
    expect(parseTrace(target, traceExpectation(target))).toEqual<unknown>(target)
    expect(parseTrace(assisted, traceExpectation(assisted))).toEqual<unknown>(assisted)
  })

  it.each([
    [
      'wrong run identity',
      (row: typeof assisted) => {
        row.configurationId = 'elsewhere'
      },
    ],
    [
      'incorrect trial ID',
      (row: typeof assisted) => {
        row.id = 'duplicate'
      },
    ],
    [
      'nonfinite time',
      (row: typeof assisted) => {
        row.primary.elapsedMs = Infinity
      },
    ],
    [
      'drifted schedule',
      (row: typeof assisted) => {
        row.controls.assistantSchedule = 'heuristic'
      },
    ],
    [
      'short output',
      (row: typeof assisted) => {
        row.primary.outputTokens = 3
      },
    ],
    [
      'instrumentation changes output',
      (row: typeof assisted) => {
        row.diagnostic.outputTokenIds[0] = 99
      },
    ],
    [
      'short proposal away from the budget boundary',
      (row: typeof assisted) => {
        row.diagnostic.counters.rounds[0].proposed = 1
        row.diagnostic.counters.draftForwardCalls = 2
      },
    ],
    [
      'inconsistent accepted and emitted counts',
      (row: typeof assisted) => {
        row.diagnostic.counters.rounds[1].accepted = 0
      },
    ],
  ] as const)('rejects %s', (_name, mutate) => {
    const row = structuredClone(assisted)

    mutate(row)
    expect(() => parseTrace(row, traceExpectation(assisted))).toThrow(
      expect.objectContaining({ code: 'INVALID_TRACE' }),
    )
  })
})
