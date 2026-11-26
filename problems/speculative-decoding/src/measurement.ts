import { sha256Hex } from './digest'
import { SpeculativeDecodingInvalidInputError } from './errors'
import * as z from 'zod/mini'
import { summarizeIssues } from './issues'
import { parseTrace, studyMethods, trialId } from './trace'
import type { GenerationTrace } from './trace'

export type StudySplit = 'development' | 'holdout'

interface PromptIdentity {
  readonly id: string
  readonly stratum: string
  readonly sha256: string
}

export interface MeasurementSettings {
  readonly temperature: number
  readonly continuationLimit: number
  readonly draftLengths: readonly number[]
  readonly seeds: readonly number[]
  readonly orderSeed: number
}

export interface MeasurementExpectation {
  readonly split: StudySplit
  readonly configurationId: string
  readonly corpusSha256: string
  readonly selectionSha256: string | null
  readonly prompts: readonly PromptIdentity[]
  readonly settings: MeasurementSettings
}

export interface Measurement {
  readonly schemaVersion: 1
  readonly split: StudySplit
  readonly configurationId: string
  readonly corpusSha256: string
  readonly selectionSha256: string | null
  readonly rows: readonly GenerationTrace[]
}

export async function methodOrder(
  promptId: string,
  seed: number,
  methods: readonly number[],
  orderSeed: number,
): Promise<number[]> {
  const keyed = await Promise.all(
    methods.map(async (method) => ({
      method,
      key: await sha256Hex(`${orderSeed}/${trialId(promptId, seed, method)}`),
    })),
  )

  return keyed.toSorted((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).map(({ method }) => method)
}

function invalid(message: string): never {
  throw new SpeculativeDecodingInvalidInputError('INVALID_MEASUREMENT', message)
}

/**
 * Parses complete pairings in recorded order, parsing every generation trace.
 *
 * @throws {SpeculativeDecodingInvalidInputError} `INVALID_MEASUREMENT` for an invalid header, coverage or order,
 * or `INVALID_TRACE` for a trial with inconsistent settings, outputs or counters.
 */
export async function parseMeasurement(value: unknown, expected: MeasurementExpectation): Promise<Measurement> {
  const { split, configurationId, corpusSha256, selectionSha256, prompts, settings } = expected
  const methods = studyMethods(settings.draftLengths)
  const parsed = z
    .looseObject({
      schemaVersion: z.literal(1),
      split: z.literal(split),
      configurationId: z.literal(configurationId),
      corpusSha256: z.literal(corpusSha256),
      selectionSha256: z.literal(selectionSha256),
      rows: z.array(z.unknown()).check(z.length(prompts.length * settings.seeds.length * methods.length)),
    })
    .safeParse(value)

  if (!parsed.success) {
    invalid(`Measurement does not match the frozen study inputs: ${summarizeIssues(parsed.error)}`)
  }

  const rows: GenerationTrace[] = []

  for (const prompt of prompts) {
    for (const seed of settings.seeds) {
      const order = await methodOrder(prompt.id, seed, methods, settings.orderSeed)

      for (const [position, draftLength] of order.entries()) {
        const row = parsed.data.rows[rows.length]
        const id = trialId(prompt.id, seed, draftLength)

        if (!z.looseObject({ id: z.literal(id) }).safeParse(row).success) {
          invalid(`Expected trial ${id} at position ${rows.length} in the randomized measurement.`)
        }

        rows.push(
          parseTrace(row, {
            configurationId,
            promptId: prompt.id,
            promptSha256: prompt.sha256,
            stratum: prompt.stratum,
            seed,
            order: position,
            draftLength,
            temperature: settings.temperature,
            continuationLimit: settings.continuationLimit,
          }),
        )
      }
    }
  }

  return { schemaVersion: 1, split, configurationId, corpusSha256, selectionSha256, rows }
}
