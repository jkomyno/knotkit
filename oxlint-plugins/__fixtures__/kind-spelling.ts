// Exercise non-kebab kinds and abbreviations on both objects and kind lists.
export const store = { kind: 'SOA' }
export const FIXTURE_KINDS = ['struct-of-arrays', 'pq-binary'] as const
export const FROZEN_KINDS: readonly string[] = Object.freeze(['hll-precision'])
export const distribution = { kind: 'chisq' }
export const spelledOut = { kind: 'chi-squared' }
export const DISTRIBUTION_KINDS = ['lnorm', 'norm', 'pois', 'binom', 'geom', 'hyper', 'unif'] as const
export const CANDIDATE_GENERATION_KINDS = ['exhaustive', 'lsh', 'locality-sensitive-hashing'] as const
