import { cosineDistance, cosineSimilarity } from './cosine'
import { indel } from './indel'
import { jaccardDistance, jaccardSimilarity } from './jaccard'
import { jaroWinklerSimilarity } from './jaro-winkler'
import { kullbackLeiblerDivergence } from './kullback-leibler'
import { damerauLevenshtein, hamming, levenshtein } from './string-distance'
import { totalVariationDistance } from './total-variation'
import type { NumericVector } from './vector'
import { euclideanDistance, manhattanDistance, meanSquaredError, squaredEuclideanDistance } from './vector-distance'

const distanceKinds = [
  'manhattan',
  'euclidean',
  'squared-euclidean',
  'mean-squared-error',
  'cosine-similarity',
  'cosine-distance',
  'kullback-leibler-divergence',
  'total-variation-distance',
  'jaccard-similarity',
  'jaccard-distance',
  'levenshtein',
  'damerau-levenshtein',
  'hamming',
  'indel',
  'jaro-winkler-similarity',
] as const

export const DISTANCE_KINDS: typeof distanceKinds = Object.freeze(distanceKinds)

export type DistanceKind = (typeof DISTANCE_KINDS)[number]
type SetKind = 'jaccard-similarity' | 'jaccard-distance'
type ProbabilityKind = 'kullback-leibler-divergence' | 'total-variation-distance'
type StringKind = 'levenshtein' | 'damerau-levenshtein' | 'hamming' | 'indel' | 'jaro-winkler-similarity'
type VectorKind = Exclude<DistanceKind, SetKind | ProbabilityKind | StringKind>

export type DistanceInputDomain = 'numeric-vector' | 'probability-vector' | 'set' | 'string'
type VectorComparison = (first: NumericVector, second: NumericVector) => number
type SetComparison = (first: ReadonlySet<unknown>, second: ReadonlySet<unknown>) => number
type StringComparison = (first: string, second: string) => number

interface Rule<Domain extends DistanceInputDomain, Compare> {
  readonly inputDomain: Domain
  readonly compare: Compare
  /** The direction in which the inputs are closer or more similar. */
  readonly better: 'lower' | 'higher'
  readonly symmetric: boolean
  /** True when the inequality holds, false when it can fail, or null for a similarity. */
  readonly triangleInequality: boolean | null
}

type DistanceRules = Readonly<Record<VectorKind, Rule<'numeric-vector', VectorComparison>>> &
  Readonly<Record<ProbabilityKind, Rule<'probability-vector', VectorComparison>>> &
  Readonly<Record<SetKind, Rule<'set', SetComparison>>> &
  Readonly<Record<StringKind, Rule<'string', StringComparison>>>

function rule<Domain extends DistanceInputDomain, Compare>(
  inputDomain: Domain,
  compare: Compare,
  metadata: Pick<Rule<Domain, Compare>, 'better' | 'symmetric' | 'triangleInequality'>,
): Rule<Domain, Compare> {
  return Object.freeze({ inputDomain, compare, ...metadata })
}

/** Comparisons and their mathematical guarantees on the declared input domain. */
export const DISTANCE_RULES: DistanceRules = Object.freeze({
  manhattan: rule('numeric-vector', manhattanDistance, { better: 'lower', symmetric: true, triangleInequality: true }),
  euclidean: rule('numeric-vector', euclideanDistance, { better: 'lower', symmetric: true, triangleInequality: true }),
  'squared-euclidean': rule('numeric-vector', squaredEuclideanDistance, {
    better: 'lower',
    symmetric: true,
    triangleInequality: false,
  }),
  'mean-squared-error': rule('numeric-vector', meanSquaredError, {
    better: 'lower',
    symmetric: true,
    triangleInequality: false,
  }),
  'cosine-similarity': rule('numeric-vector', cosineSimilarity, {
    better: 'higher',
    symmetric: true,
    triangleInequality: null,
  }),
  'cosine-distance': rule('numeric-vector', cosineDistance, {
    better: 'lower',
    symmetric: true,
    triangleInequality: false,
  }),
  'kullback-leibler-divergence': rule('probability-vector', kullbackLeiblerDivergence, {
    better: 'lower',
    symmetric: false,
    triangleInequality: false,
  }),
  'total-variation-distance': rule('probability-vector', totalVariationDistance, {
    better: 'lower',
    symmetric: true,
    triangleInequality: true,
  }),
  'jaccard-similarity': rule('set', jaccardSimilarity, { better: 'higher', symmetric: true, triangleInequality: null }),
  'jaccard-distance': rule('set', jaccardDistance, { better: 'lower', symmetric: true, triangleInequality: true }),
  levenshtein: rule('string', levenshtein, { better: 'lower', symmetric: true, triangleInequality: true }),
  'damerau-levenshtein': rule('string', damerauLevenshtein, {
    better: 'lower',
    symmetric: true,
    triangleInequality: true,
  }),
  hamming: rule('string', hamming, { better: 'lower', symmetric: true, triangleInequality: true }),
  indel: rule('string', indel, { better: 'lower', symmetric: true, triangleInequality: true }),
  'jaro-winkler-similarity': rule('string', jaroWinklerSimilarity, {
    better: 'higher',
    symmetric: true,
    triangleInequality: null,
  }),
})

export type DistanceRule = DistanceRules[DistanceKind]
