import { splitmix32, uniformInt } from 'knotkit/prng'
import { SpeculativeDecodingInvalidInputError } from '../src/errors'
import { TARGET_ONLY_DRAFT_LENGTH, studyMethods, trialId } from '../src/trace'
import type { GenerationTrace } from '../src/trace'

export interface PairedInterval {
  readonly improvement: number
  readonly lower95: number
  readonly upper95: number
}

export interface LatencySummary {
  readonly draftLength: number
  readonly trials: number
  readonly p50Ms: number
  readonly p95Ms: number
  readonly tokensPerSecond: number
  readonly peakAllocatedBytes: number
  readonly targetForwardCalls: number
  readonly draftForwardCalls: number
  readonly proposed: number
  readonly accepted: number
  readonly acceptanceRate: number | null
  readonly medianDiagnosticOverheadMs: number
  readonly medianDiagnosticOverheadFraction: number
  readonly medianPhaseMs: {
    readonly targetPrefill: number
    readonly targetDecode: number
    readonly draftPrefill: number
    readonly draftDecode: number
  }
}

export type PerformanceConclusion = 'practical-improvement' | 'practical-shortfall' | 'inconclusive'

function quantile(sorted: readonly number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction
  const lower = Math.floor(position)

  return sorted[lower] + (position - lower) * (sorted[Math.ceil(position)] - sorted[lower])
}

function median(values: readonly number[]): number {
  return quantile(
    values.toSorted((a, b) => a - b),
    0.5,
  )
}

interface PromptRatios {
  readonly stratum: string
  readonly values: number[]
}

function ratiosByPrompt(rows: readonly GenerationTrace[], draftLength: number): PromptRatios[] {
  const baselineMs = new Map(
    rows.filter((row) => row.draftLength === TARGET_ONLY_DRAFT_LENGTH).map((row) => [row.id, row.primary.elapsedMs]),
  )
  const pairedRatio = (row: GenerationTrace): number => {
    const id = trialId(row.promptId, row.seed, TARGET_ONLY_DRAFT_LENGTH)
    const targetMs = baselineMs.get(id)

    if (targetMs === undefined) {
      throw new SpeculativeDecodingInvalidInputError('INVALID_MEASUREMENT', `Missing target-only trial ${id}.`)
    }

    return row.primary.elapsedMs / targetMs
  }
  const prompts = Map.groupBy(
    rows.filter((row) => row.draftLength === draftLength),
    (row) => row.promptId,
  )

  return [...prompts.values()].map((trials) => ({ stratum: trials[0].stratum, values: trials.map(pairedRatio) }))
}

export function selectDraftLength(rows: readonly GenerationTrace[], lengths: readonly number[]): number {
  return lengths
    .map((length) => ({ length, ratio: median(ratiosByPrompt(rows, length).flatMap(({ values }) => values)) }))
    .toSorted((a, b) => a.ratio - b.ratio || a.length - b.length)[0].length
}

export function pairedInterval(
  rows: readonly GenerationTrace[],
  length: number,
  seed: number,
  replicates: number,
): PairedInterval {
  const prompts = ratiosByPrompt(rows, length)
  const strata = Map.groupBy(prompts, (prompt) => prompt.stratum)
  const random = splitmix32(seed)
  const bootstrap: number[] = []

  for (let replicate = 0; replicate < replicates; replicate++) {
    const ratios: number[] = []

    for (const stratum of strata.values()) {
      for (let i = 0; i < stratum.length; i++) {
        ratios.push(...stratum[uniformInt(random, stratum.length)].values)
      }
    }

    bootstrap.push(1 - median(ratios))
  }

  bootstrap.sort((a, b) => a - b)
  return {
    improvement: 1 - median(prompts.flatMap(({ values }) => values)),
    lower95: quantile(bootstrap, 0.025),
    upper95: quantile(bootstrap, 0.975),
  }
}

export function performanceConclusion(interval: PairedInterval, threshold: number): PerformanceConclusion {
  if (interval.lower95 >= threshold) {
    return 'practical-improvement'
  }

  if (interval.upper95 < threshold) {
    return 'practical-shortfall'
  }

  return 'inconclusive'
}

export function summarizeLatency(rows: readonly GenerationTrace[], lengths: readonly number[]): LatencySummary[] {
  return studyMethods(lengths).map((draftLength) => {
    const trials = rows.filter((row) => row.draftLength === draftLength)
    const times = trials.map((row) => row.primary.elapsedMs).toSorted((a, b) => a - b)

    let totalTokens = 0
    let peakAllocatedBytes = 0
    let targetForwardCalls = 0
    let draftForwardCalls = 0
    let proposed = 0
    let accepted = 0

    for (const trial of trials) {
      totalTokens += trial.primary.outputTokens
      peakAllocatedBytes = Math.max(peakAllocatedBytes, trial.primary.peakAllocatedBytes)
      const counters = trial.diagnostic.counters

      targetForwardCalls += counters.targetForwardCalls
      draftForwardCalls += counters.draftForwardCalls

      for (const round of counters.rounds) {
        proposed += round.proposed
        accepted += round.accepted
      }
    }

    return {
      draftLength,
      trials: trials.length,
      p50Ms: quantile(times, 0.5),
      p95Ms: quantile(times, 0.95),
      tokensPerSecond: (1_000 * totalTokens) / times.reduce((sum, time) => sum + time, 0),
      peakAllocatedBytes,
      targetForwardCalls,
      draftForwardCalls,
      proposed,
      accepted,
      acceptanceRate: proposed === 0 ? null : accepted / proposed,
      medianDiagnosticOverheadMs: median(trials.map((trial) => trial.diagnostic.elapsedMs - trial.primary.elapsedMs)),
      medianDiagnosticOverheadFraction: median(
        trials.map((trial) => trial.diagnostic.elapsedMs / trial.primary.elapsedMs - 1),
      ),
      medianPhaseMs: {
        targetPrefill: median(trials.map((trial) => trial.diagnostic.counters.targetPrefillMs)),
        targetDecode: median(trials.map((trial) => trial.diagnostic.counters.targetDecodeMs)),
        draftPrefill: median(trials.map((trial) => trial.diagnostic.counters.draftPrefillMs)),
        draftDecode: median(trials.map((trial) => trial.diagnostic.counters.draftDecodeMs)),
      },
    }
  })
}
