import type { EvaluationRawRecord } from './protocol.ts'

const EXPECTED_BOUNDARIES: Readonly<Record<EvaluationRawRecord['operation'], string>> = {
  construction: 'factory construction including hash binding and state allocation',
  update: 'update method including scalar hashing',
  query: '',
  merge: 'merge method with preconstructed compatible operands',
  reduce: 'reduction method with source construction outside timing',
  serialize: 'canonical binary serialization including allocation',
  restore: 'binary restoration including validation and allocation',
}

const EXPECTED_QUERY_BOUNDARIES: Readonly<Record<EvaluationRawRecord['family'], string>> = {
  'split-block-bloom-filter': 'membership query including scalar hashing',
  hyperloglog: 'cardinality query over precomputed sketch state',
  'count-min-sketch': 'frequency query including scalar hashing',
  minhash: 'similarity query over precomputed compatible sketches',
}

export function expectedHashCost(
  family: EvaluationRawRecord['family'],
  operation: EvaluationRawRecord['operation'],
): EvaluationRawRecord['hashCost'] {
  if (operation === 'update') {
    return 'included'
  }
  if (operation === 'query' && (family === 'split-block-bloom-filter' || family === 'count-min-sketch')) {
    return 'included'
  }
  return 'not-applicable'
}

export function expectedTimedBoundary(
  family: EvaluationRawRecord['family'],
  operation: EvaluationRawRecord['operation'],
): string {
  if (operation === 'query') {
    return EXPECTED_QUERY_BOUNDARIES[family]
  }
  return EXPECTED_BOUNDARIES[operation]
}

export function admitEvaluationRecord(record: EvaluationRawRecord): EvaluationRawRecord {
  let invalidReason: string | null = null
  if (!record.accuracy.admitted || record.accuracy.observed > record.accuracy.targetMaximum) {
    invalidReason = 'accuracy admission failed before timing'
  } else if (record.hashCost !== expectedHashCost(record.family, record.operation)) {
    invalidReason = 'hash cost does not match the predeclared family operation'
  } else if (record.timedBoundary !== expectedTimedBoundary(record.family, record.operation)) {
    invalidReason = 'timed boundary does not match the predeclared protocol'
  } else if (record.baselineClassification !== 'qualifying-pure-javascript') {
    invalidReason = 'implementation is contextual and cannot support a product performance claim'
  } else if (record.browserBudget !== null && !record.browserBudget.met) {
    invalidReason = 'browser workload exceeded its predeclared main-thread budget'
  }
  return { ...record, admitted: invalidReason === null, invalidReason }
}
