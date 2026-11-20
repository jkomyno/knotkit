import { exhaustive, localitySensitiveHashing } from './detect'

export const CANDIDATE_GENERATION_KINDS: readonly ['exhaustive', 'locality-sensitive-hashing'] = Object.freeze([
  'exhaustive',
  'locality-sensitive-hashing',
])

export const __CANDIDATE_GENERATION_LAYOUTS: Readonly<{
  exhaustive: typeof exhaustive
  'locality-sensitive-hashing': typeof localitySensitiveHashing
}> = Object.freeze({
  exhaustive,
  'locality-sensitive-hashing': localitySensitiveHashing,
})
