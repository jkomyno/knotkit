import { readFileSync } from 'node:fs'
import type { Demo } from '../../scripts/demos/types'
import { __WORD_GRAPH_LAYOUTS, ladderDistribution, parseWords, shortestLadder } from './src'

export const demo: Demo = {
  title: 'Word ladder',
  context: 'A word ladder changes one letter at a time. Each intermediate step must be a word in the dictionary.',
  build: () => {
    const dictionary = parseWords(readFileSync(new URL('./fixtures/sgb-words.txt', import.meta.url), 'utf8'))
    const graph = __WORD_GRAPH_LAYOUTS['compressed-sparse-row'](dictionary)
    const ladder = shortestLadder(graph, { from: 'chaos', to: 'order' })
    const distributions = ['chaos', 'order'].map((word) => ({ word, ...ladderDistribution(graph, word) }))

    return {
      summary: [
        `chaos to order: ${(ladder?.length ?? 1) - 1} single-letter changes.`,
        ladder?.join(' -> ') ?? 'No ladder found.',
        `The Stanford GraphBase dictionary has ${dictionary.words.length} words. From chaos, ${distributions[0].unreachable} are unreachable.`,
      ],
      figures: [
        {
          id: 'word-ladder-distances',
          plots: [
            {
              title: 'How far can one word reach?',
              xLabel: 'Single-letter changes',
              yLabel: 'Words at this distance',
              series: distributions.map(({ word, counts }) => ({
                label: `From ${word}`,
                x: Array.from(counts, (_, distance) => distance),
                y: Array.from(counts),
                kind: 'step',
              })),
            },
          ],
        },
      ],
    }
  },
}
