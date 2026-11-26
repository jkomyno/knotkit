import * as z from 'zod/mini'
import { SpeculativeDecodingInvalidInputError } from './errors'
import { nonNegativeCount, nonNegativeSafeNumber, positiveCount, positiveSafeNumber, summarizeIssues } from './issues'

export interface TraceIdentity {
  readonly configurationId: string
  readonly promptId: string
  readonly promptSha256: string
  readonly stratum: string
  readonly seed: number
  readonly order: number
  readonly draftLength: number
}

export interface TraceExpectation extends TraceIdentity {
  readonly temperature: number
  readonly continuationLimit: number
}

export interface GenerationTiming {
  readonly elapsedMs: number
  readonly outputTokens: number
  readonly outputTokenIds: readonly number[]
  readonly peakAllocatedBytes: number
}

export interface GenerationRound {
  readonly proposed: number
  readonly accepted: number
  readonly emitted: number
}

export interface GenerationCounters {
  readonly targetForwardCalls: number
  readonly draftForwardCalls: number
  readonly rounds: readonly GenerationRound[]
  readonly targetPrefillMs: number
  readonly targetDecodeMs: number
  readonly draftPrefillMs: number
  readonly draftDecodeMs: number
}

export interface GenerationTrace extends TraceIdentity {
  readonly id: string
  readonly controls: GenerationControls
  readonly primary: GenerationTiming
  readonly diagnostic: GenerationTiming & { readonly counters: GenerationCounters }
}

interface GenerationControls {
  readonly temperature: number
  readonly continuationLimit: number
  readonly draftLength: number
  readonly doSample: true
  readonly topK: 0
  readonly topP: 1
  readonly eosTokenId: null
  readonly assistantSchedule: 'constant' | null
  readonly assistantConfidenceThreshold: 0 | null
  readonly ensembleWeighting: false
  readonly processors: readonly string[]
}

export const TARGET_ONLY_DRAFT_LENGTH = 0

const PROCESSORS = ['SuppressTokensLogitsProcessor', 'TemperatureLogitsWarper'] as const

const count = nonNegativeCount()
const round = z.object({ proposed: count, accepted: count, emitted: count })

export function studyMethods(draftLengths: readonly number[]): number[] {
  return [TARGET_ONLY_DRAFT_LENGTH, ...draftLengths]
}

export function trialId(promptId: string, seed: number, draftLength: number): string {
  return `${promptId}/${seed}/${draftLength}`
}

function controlsFor(expected: TraceExpectation): GenerationControls {
  const assisted = expected.draftLength > 0

  return {
    temperature: expected.temperature,
    continuationLimit: expected.continuationLimit,
    draftLength: expected.draftLength,
    doSample: true,
    topK: 0,
    topP: 1,
    eosTokenId: null,
    assistantSchedule: assisted ? 'constant' : null,
    assistantConfidenceThreshold: assisted ? 0 : null,
    ensembleWeighting: false,
    processors: PROCESSORS,
  }
}

function controlsSchema(controls: GenerationControls) {
  return z.strictObject({
    temperature: z.literal(controls.temperature),
    continuationLimit: z.literal(controls.continuationLimit),
    draftLength: z.literal(controls.draftLength),
    doSample: z.literal(controls.doSample),
    topK: z.literal(controls.topK),
    topP: z.literal(controls.topP),
    eosTokenId: z.literal(controls.eosTokenId),
    assistantSchedule: z.literal(controls.assistantSchedule),
    assistantConfidenceThreshold: z.literal(controls.assistantConfidenceThreshold),
    ensembleWeighting: z.literal(controls.ensembleWeighting),
    processors: z.tuple([z.literal(PROCESSORS[0]), z.literal(PROCESSORS[1])]),
  })
}

function timingFields(limit: number) {
  return {
    elapsedMs: positiveSafeNumber(),
    outputTokens: z.literal(limit),
    outputTokenIds: z.array(count).check(z.length(limit)),
    peakAllocatedBytes: positiveCount(),
  }
}

function accountsForBudget(counters: GenerationCounters, limit: number, draftLength: number): boolean {
  let remaining = limit
  let proposedTotal = 0

  for (const { proposed, accepted, emitted } of counters.rounds) {
    if (remaining <= 0 || proposed !== Math.min(draftLength, remaining - 1) || accepted > proposed) {
      return false
    }

    if (emitted !== accepted + 1) {
      return false
    }

    remaining -= emitted
    proposedTotal += proposed
  }

  return (
    remaining === 0 &&
    counters.targetForwardCalls === counters.rounds.length &&
    counters.draftForwardCalls === proposedTotal
  )
}

function countersSchema(limit: number, draftLength: number) {
  if (draftLength === TARGET_ONLY_DRAFT_LENGTH) {
    return z.object({
      targetForwardCalls: z.literal(limit),
      draftForwardCalls: z.literal(0),
      rounds: z.tuple([]),
      targetPrefillMs: nonNegativeSafeNumber(),
      targetDecodeMs: nonNegativeSafeNumber(),
      draftPrefillMs: z.literal(0),
      draftDecodeMs: z.literal(0),
    })
  }

  return z
    .object({
      targetForwardCalls: count,
      draftForwardCalls: count,
      rounds: z.array(round),
      targetPrefillMs: nonNegativeSafeNumber(),
      targetDecodeMs: nonNegativeSafeNumber(),
      draftPrefillMs: nonNegativeSafeNumber(),
      draftDecodeMs: nonNegativeSafeNumber(),
    })
    .check(
      z.refine((counters) => accountsForBudget(counters, limit, draftLength), {
        message: 'must be verification rounds that account for the output budget and model calls',
      }),
    )
}

/**
 * Parses a trial against its pinned identity, generation controls and token budget.
 *
 * @throws {SpeculativeDecodingInvalidInputError} `INVALID_TRACE` for inconsistent identity, controls, timings or counters.
 */
export function parseTrace(value: unknown, expected: TraceExpectation): GenerationTrace {
  const { temperature: _temperature, continuationLimit, ...identity } = expected
  const id = trialId(identity.promptId, identity.seed, identity.draftLength)
  const controls = controlsFor(expected)
  const timing = timingFields(continuationLimit)
  const trace = z
    .object({
      id: z.literal(id),
      configurationId: z.literal(identity.configurationId),
      promptId: z.literal(identity.promptId),
      promptSha256: z.literal(identity.promptSha256),
      stratum: z.literal(identity.stratum),
      seed: z.literal(identity.seed),
      order: z.literal(identity.order),
      draftLength: z.literal(identity.draftLength),
      controls: controlsSchema(controls),
      primary: z.object(timing),
      diagnostic: z.object({ ...timing, counters: countersSchema(continuationLimit, identity.draftLength) }),
    })
    .check(
      z.refine(
        ({ primary, diagnostic }) =>
          diagnostic.outputTokenIds.every((token, index) => token === primary.outputTokenIds[index]),
        { message: 'must be a diagnostic pass that reproduces the primary continuation' },
      ),
    )
  const parsed = trace.safeParse(value)

  if (!parsed.success) {
    throw new SpeculativeDecodingInvalidInputError('INVALID_TRACE', `Trial ${id}: ${summarizeIssues(parsed.error)}`)
  }

  return { ...identity, id, controls, primary: parsed.data.primary, diagnostic: parsed.data.diagnostic }
}
