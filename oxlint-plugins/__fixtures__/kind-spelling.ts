// Violates `knotkit/kind-spelling` three ways: a non-kebab `kind`, an
// abbreviation inside a `*_KINDS` array, and an abbreviation inside a frozen
// `*_KINDS` array.
export const store = { kind: 'SOA' }
export const FIXTURE_KINDS = ['struct-of-arrays', 'pq-binary'] as const
export const FROZEN_KINDS: readonly string[] = Object.freeze(['hll-precision'])
