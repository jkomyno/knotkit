import { readFileSync } from 'node:fs'
import type { Demo } from '../../scripts/demos/types'
import { __WORD_GRAPH_LAYOUTS, ladderDistribution, parseWords, shortestLadder } from './src'

const grouped = new Intl.NumberFormat('en-US')

export const demo: Demo = {
  title: 'Word ladder',
  context: 'A word ladder changes one letter at a time. Each intermediate step must be a word in the dictionary.',
  build: () => {
    const dictionary = parseWords(readFileSync(new URL('./fixtures/sgb-words.txt', import.meta.url), 'utf8'))
    const graph = __WORD_GRAPH_LAYOUTS['compressed-sparse-row'](dictionary)
    const ladder = shortestLadder(graph, { from: 'chaos', to: 'order' })
    const distributions = ['chaos', 'order'].map((word) => ({ word, ...ladderDistribution(graph, word) }))
    const changes = (ladder?.length ?? 1) - 1
    const reachable = distributions[0].counts.reduce((total, count) => total + count, 0)
    const farthest = Math.max(...distributions.map(({ counts }) => counts.length - 1))
    const profiles = distributions.map(({ word, counts }) => {
      const within: number[] = []

      for (let distance = 0; distance <= farthest; distance += 1) {
        within.push((within[distance - 1] ?? 0) + (counts[distance] ?? 0))
      }

      const shares = within.map((total) => (100 * total) / reachable)

      return { word, shares, half: shares.findIndex((share) => share >= 50), eccentricity: counts.length - 1 }
    })
    const [chaos, order] = profiles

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
              title: `Same ${grouped.format(reachable)} words: half lie within ${chaos.half} changes of chaos, ${order.half} of order`,
              xLabel: `Single-letter changes (chaos → order takes ${changes}; ${grouped.format(dictionary.words.length - reachable)} of ${grouped.format(dictionary.words.length)} words are unreachable)`,
              yLabel: 'Share of the reachable words within this many changes (%)',
              xTicks: [0, chaos.half, order.half, chaos.eccentricity, farthest].map((value) => ({
                value,
                label: String(value),
              })),
              yTicks: [0, 50, 100].map((value) => ({ value, label: String(value) })),
              references: [{ axis: 'y', value: 50 }],
              notes: profiles.map(({ word, eccentricity }) => ({
                x: eccentricity,
                y: 100,
                text: `${word}: all within ${eccentricity}`,
                placement: 'below',
              })),
              series: profiles.map(({ word, shares }) => ({
                label: `From ${word}`,
                x: shares.map((_, distance) => distance),
                y: shares,
              })),
            },
          ],
        },
      ],
    }
  },
}
