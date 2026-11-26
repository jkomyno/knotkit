import { readFileSync, writeFileSync } from 'node:fs'
import corpus from '../configs/corpus.json'
import frozen from '../configs/frozen.json'
import settings from '../configs/runtime.json'
import * as z from 'zod/mini'
import { sha256Hex } from '../src/digest'
import { positiveCount, positiveSafeNumber, safeNumber, summarizeIssues } from '../src/issues'
import { parseMeasurement } from '../src/measurement'
import type { MeasurementExpectation, StudySplit } from '../src/measurement'
import { pairedInterval, performanceConclusion, selectDraftLength, summarizeLatency } from './statistics'

function projectDigest(path: string): Promise<string> {
  return sha256Hex(readFileSync(new URL(path, import.meta.url)))
}

function readJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(bytes))
}

function proportionAtMost(max: number) {
  return z.number().check(z.gte(0), z.lte(max))
}

function atLeast(minimum: number) {
  return z.custom<number>((value) => typeof value === 'number' && value >= minimum, {
    message: `must be at least ${minimum}`,
  })
}

const nonEmptyString = () => z.string().check(z.minLength(1))

async function preflightMetadata(bytes: Uint8Array): Promise<Record<string, unknown>> {
  const json = readJson(bytes)
  const recorded = z.looseObject({ metadata: z.record(z.string(), z.unknown()) }).safeParse(json)

  if (!recorded.success) {
    throw new Error(`Preflight receipt has no metadata record: ${summarizeIssues(recorded.error)}`)
  }

  const receipt = z
    .looseObject({
      schemaVersion: z.literal(1),
      preflightSha256: z.literal(await projectDigest('../python/preflight.py')),
      measurementSha256: z.literal(await projectDigest('../python/measure.py')),
      metadata: z.looseObject({
        configSha256: z.literal(await projectDigest('../configs/runtime.json')),
        frozenSha256: z.literal(await projectDigest('../configs/frozen.json')),
        lockSha256: z.literal(await projectDigest('../python/uv.lock')),
        adapterSha256: z.literal(await projectDigest('../python/run_generation.py')),
        python: z.literal(frozen.python),
        torch: z.literal(frozen.torch),
        transformers: z.literal(frozen.transformers),
        cuda: z.literal(frozen.cuda),
        precision: z.literal(frozen.precision),
        attention: z.literal(frozen.attention),
        cacheImplementation: z.literal(frozen.cacheImplementation),
        modelRevisions: z.looseObject({
          draft: z.literal(frozen.draft.revision),
          target: z.literal(frozen.target.revision),
        }),
        device: z.looseObject({
          uuid: nonEmptyString(),
          name: nonEmptyString(),
          driverVersion: nonEmptyString(),
          totalMemoryBytes: positiveCount(),
        }),
      }),
      probabilityCheck: z.looseObject({
        checkedRows: positiveCount(),
        maxAbsoluteDelta: proportionAtMost(frozen.maxTargetProbabilityDelta),
        maxTotalVariation: proportionAtMost(frozen.maxTargetTotalVariation),
      }),
      throughputCheck: z
        .looseObject({
          targetTokensPerSecond: positiveSafeNumber(),
          draftTokensPerSecond: safeNumber(),
          draftToTargetRatio: atLeast(frozen.minDraftThroughputRatio),
        })
        .check(
          z.refine(
            (throughput) =>
              throughput.draftToTargetRatio === throughput.draftTokensPerSecond / throughput.targetTokensPerSecond,
            { message: 'must be a draft-to-target ratio of the recorded throughputs' },
          ),
        ),
    })
    .safeParse(json)

  if (!receipt.success) {
    throw new Error(`Preflight receipt differs from the pinned study: ${summarizeIssues(receipt.error)}`)
  }

  return recorded.data.metadata
}

async function frozenCorpusDigest(): Promise<string> {
  const corpusSha256 = await projectDigest('../configs/corpus.json')
  const frozenHash = readFileSync(new URL('../configs/corpus.sha256', import.meta.url), 'utf8').trim()

  if (corpusSha256 !== frozenHash) {
    throw new Error('Corpus bytes differ from the frozen inventory.')
  }

  return corpusSha256
}

async function measurementExpectation(
  split: StudySplit,
  configurationId: string,
  corpusSha256: string,
  selectionSha256: string | null,
): Promise<MeasurementExpectation> {
  return {
    split,
    configurationId,
    corpusSha256,
    selectionSha256,
    settings,
    prompts: await Promise.all(
      corpus[split].map(async ({ id, stratum, text }) => ({ id, stratum, sha256: await sha256Hex(text) })),
    ),
  }
}

function usage(): never {
  throw new Error(
    'Usage: report.ts freeze <preflight.json> <development.json> <selection.json>\n' +
      '       report.ts replay <preflight.json> <development.json> <selection.json> <holdout.json>',
  )
}

async function main(args: readonly string[]): Promise<void> {
  const [command, preflightPath, developmentPath, selectionPath, holdoutPath] = args

  if (
    (command !== 'freeze' && command !== 'replay') ||
    (command === 'freeze' && args.length !== 4) ||
    (command === 'replay' && args.length !== 5)
  ) {
    usage()
  }

  const preflightBytes = readFileSync(preflightPath)
  const metadata = await preflightMetadata(preflightBytes)
  const configurationId = await sha256Hex(preflightBytes)
  const developmentBytes = readFileSync(developmentPath)
  const corpusSha256 = await frozenCorpusDigest()
  const development = await parseMeasurement(
    readJson(developmentBytes),
    await measurementExpectation('development', configurationId, corpusSha256, null),
  )
  const selection = {
    schemaVersion: 1,
    configurationId,
    corpusSha256: development.corpusSha256,
    developmentSha256: await sha256Hex(developmentBytes),
    draftLength: selectDraftLength(development.rows, settings.draftLengths),
  }

  if (command === 'freeze') {
    writeFileSync(selectionPath, JSON.stringify(selection, null, 2) + '\n', { flag: 'wx' })
    console.log(`Froze draft length ${selection.draftLength} in ${selectionPath}`)
    return
  }

  const selectionBytes = readFileSync(selectionPath)
  const recordedSelection = z
    .looseObject({
      schemaVersion: z.literal(selection.schemaVersion),
      configurationId: z.literal(selection.configurationId),
      corpusSha256: z.literal(selection.corpusSha256),
      developmentSha256: z.literal(selection.developmentSha256),
      draftLength: z.literal(selection.draftLength),
    })
    .safeParse(readJson(selectionBytes))

  if (!recordedSelection.success) {
    throw new Error(`Frozen selection differs from development replay: ${summarizeIssues(recordedSelection.error)}`)
  }

  const holdoutBytes = readFileSync(holdoutPath)
  const holdout = await parseMeasurement(
    readJson(holdoutBytes),
    await measurementExpectation('holdout', configurationId, corpusSha256, await sha256Hex(selectionBytes)),
  )
  const interval = pairedInterval(
    holdout.rows,
    selection.draftLength,
    settings.bootstrapSeed,
    settings.bootstrapReplicates,
  )

  console.log(
    JSON.stringify(
      {
        schemaVersion: 1,
        configurationId,
        metadata,
        corpusSha256: development.corpusSha256,
        developmentSha256: selection.developmentSha256,
        selectionSha256: holdout.selectionSha256,
        holdoutSha256: await sha256Hex(holdoutBytes),
        primaryHoldout: {
          draftLength: selection.draftLength,
          ...interval,
          practicalThreshold: settings.practicalThreshold,
          bootstrapSeed: settings.bootstrapSeed,
          bootstrapReplicates: settings.bootstrapReplicates,
          conclusion: performanceConclusion(interval, settings.practicalThreshold),
        },
        development: summarizeLatency(development.rows, settings.draftLengths),
        holdoutDescriptive: summarizeLatency(holdout.rows, settings.draftLengths),
      },
      null,
      2,
    ),
  )
}

if (import.meta.main) {
  await main(process.argv.slice(2))
}
