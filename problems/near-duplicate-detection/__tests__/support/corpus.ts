import { splitmix32, uniformInt } from '@knotkit/prng'
import { shuffled, weightedChoice } from '@knotkit/sampling'

export interface CorpusSpec {
  readonly seed: number
  readonly vocabularySize: number
  readonly wordsPerDocument: number
  readonly clusterCount: number
  readonly backgroundCount: number
  readonly editLevels: readonly { readonly substitutions: number; readonly deletions: number }[]
}

/** Generate named tab-separated records. The two records in a cluster share an edit level and origin. */
export function simulateCorpus(spec: CorpusSpec): string {
  const random = splitmix32(spec.seed)
  const weights = Array.from({ length: spec.vocabularySize }, (_, rank) => 1 / (rank + 1))
  const positions = Array.from({ length: spec.wordsPerDocument }, (_, position) => position)
  const drawWords = (): number[] => positions.map(() => weightedChoice(random, weights))
  const records: string[] = []

  function record(name: string, words: readonly number[]): void {
    records.push(`${name}\t${words.map((word) => `word${word}`).join(' ')}\n`)
  }

  for (let cluster = 0; cluster < spec.clusterCount; cluster += 1) {
    const level = cluster % spec.editLevels.length
    const { substitutions, deletions } = spec.editLevels[level]
    const words = drawWords()
    const edited = shuffled(random, positions)
    record(`cluster-${cluster}-level-${level}-base`, words)

    for (const position of edited.slice(0, substitutions)) {
      const offset = 1 + uniformInt(random, spec.vocabularySize - 1)
      words[position] = (words[position] + offset) % spec.vocabularySize
    }
    const removed = new Set(edited.slice(substitutions, substitutions + deletions))
    record(
      `cluster-${cluster}-level-${level}-copy`,
      words.filter((_, position) => !removed.has(position)),
    )
  }

  for (let background = 0; background < spec.backgroundCount; background += 1) {
    record(`background-${background}`, drawWords())
  }
  return records.join('')
}
