// Violates `knotkit/kind-spelling` through the same indirection, one hop deeper.
const segmentWords = ['hll-precision', 'pq-binary'] as const
const fixtureKinds = Object.freeze(segmentWords)

export const FIXTURE_INDIRECT_KINDS: readonly string[] = Object.freeze(fixtureKinds)
