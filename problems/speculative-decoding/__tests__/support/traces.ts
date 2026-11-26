import type { TraceExpectation, TraceIdentity } from 'src/trace'
import fixture from '../../fixtures/traces/one-prompt.json'

type TraceRow = (typeof fixture)[number]

export const targetTrace: TraceRow = fixture[0]
export const assistedTrace: TraceRow = fixture[1]
export const TRACE_SETTINGS = { temperature: 0.8, continuationLimit: 4 } as const

export function traceExpectation(row: TraceIdentity): TraceExpectation {
  const { configurationId, promptId, promptSha256, stratum, seed, order, draftLength } = row

  return { configurationId, promptId, promptSha256, stratum, seed, order, draftLength, ...TRACE_SETTINGS }
}
