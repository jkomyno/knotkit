import { scriptedRandomSource } from '@knotkit/testing'

export function sourceFromDraws(draws: readonly number[]): () => number {
  return scriptedRandomSource(draws).source
}
