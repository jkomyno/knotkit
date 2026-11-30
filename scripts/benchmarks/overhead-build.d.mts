export const BUILD_INVOCATIONS_PER_SAMPLE: number
export function buildBatch(build: () => number, emit: (checksum: number) => void): () => void
