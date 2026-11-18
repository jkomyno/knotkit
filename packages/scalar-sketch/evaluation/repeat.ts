import { EVALUATION_OUTPUT_RELATIVE, EVALUATION_REPEATABILITY_FLOOR, accuracyObservationsEqual } from './protocol.ts'
import type { EvaluationClaim, EvaluationRawRecord } from './protocol.ts'

const repositoryRoot = Bun.fileURLToPath(new URL('../../..', import.meta.url))
const rawRoot = `${repositoryRoot}/${EVALUATION_OUTPUT_RELATIVE}/raw`

async function records(name: string): Promise<EvaluationRawRecord[]> {
  return JSON.parse(await Bun.file(`${rawRoot}/${name}`).text()) as EvaluationRawRecord[]
}

function key(record: EvaluationRawRecord): string {
  return [record.caseId, record.runtime, record.implementation, record.operation].join('|')
}

function reference(record: EvaluationRawRecord, repeated = false): string {
  return `raw/${repeated ? 'repeat-' : ''}${record.runtime}.json#${record.caseId}|${record.implementation}|${record.operation}`
}

const unstableReferences = new Set<string>()

for (const runtime of ['bun', 'webview'] as const) {
  const primary = await records(`${runtime}.json`)
  const repeated = await records(`repeat-${runtime}.json`)
  const repeatedByKey = new Map(repeated.map((record) => [key(record), record]))
  for (const original of primary) {
    const rerun = repeatedByKey.get(key(original))
    if (rerun === undefined) {
      throw new Error(`Repeat run is missing ${key(original)}`)
    }
    if (original.admitted !== rerun.admitted || original.accuracy.admitted !== rerun.accuracy.admitted) {
      throw new Error(`Repeat admission changed for ${key(original)}`)
    }
    if (!accuracyObservationsEqual(original.accuracy.observed, rerun.accuracy.observed)) {
      throw new Error(`Repeat accuracy changed for ${key(original)}`)
    }
    const relativeChange = Math.abs(original.median - rerun.median) / Math.max(1, original.median)
    const observedNoise = Math.max(
      original.uncertainty.value / Math.max(1, original.median),
      rerun.uncertainty.value / Math.max(1, rerun.median),
    )
    if (relativeChange > Math.max(EVALUATION_REPEATABILITY_FLOOR, observedNoise * 4) + 0.01) {
      unstableReferences.add(reference(original))
      unstableReferences.add(reference(rerun, true))
    }
    if (rerun.browserBudget !== null && !rerun.browserBudget.met) {
      throw new Error(`Repeated Bun.WebView workload exceeded its budget for ${key(rerun)}`)
    }
  }
}

const claims = JSON.parse(await Bun.file(`${rawRoot}/../claims.json`).text()) as EvaluationClaim[]
for (const claim of claims) {
  if (claim.admittedRawRecords.some((record) => unstableReferences.has(record))) {
    throw new Error(`Claim ${claim.id} depends on an unstable controlled rerun`)
  }
}
