import { exhaustive, localitySensitiveHashing } from './detect'

/** Candidate-generation kinds, in the order used by the conformance suite. */
export const CANDIDATE_GENERATION_KINDS: readonly ['exhaustive', 'locality-sensitive-hashing'] = Object.freeze([
  'exhaustive',
  'locality-sensitive-hashing',
])

/** Factories for every candidate-generation kind. */
export const CANDIDATE_GENERATION_LAYOUTS: Readonly<{
  exhaustive: typeof exhaustive
  'locality-sensitive-hashing': typeof localitySensitiveHashing
}> = Object.freeze({
  exhaustive,
  'locality-sensitive-hashing': localitySensitiveHashing,
})
