import { evolution, rankSelection, swapMutation } from 'knotkit/evolution'
import { splitmix32, uniformInt } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'
import type { Demo } from '../../scripts/demos/types'

export const demo: Demo = {
  title: 'Evolving a permutation',
  context: 'Evolutionary search improves a population of candidate solutions and keeps the best one it has seen.',
  build: () => {
    const items = [0, 1, 2, 3, 4, 5, 6, 7]
    const initialRandom = splitmix32(17)
    const engine = evolution<readonly number[]>({
      initialPopulation: Array.from({ length: 12 }, () => shuffled(initialRandom, items)),
      evaluate: (candidate) => candidate.reduce((total, value, index) => total + Math.abs(value - index), 0),
      objective: 'minimize',
      random: splitmix32(42),
      nextPopulation: ({ snapshot, random }) => {
        const scores = snapshot.population.map(({ score }) => score)
        const parents = rankSelection(random, scores, scores.length, 'minimize')

        return parents.map((index) => {
          const first = uniformInt(random, items.length)
          const second = (first + 1 + uniformInt(random, items.length - 1)) % items.length

          return swapMutation(snapshot.population[index].value, first, second)
        })
      },
    })
    const snapshots = [engine.snapshot(), ...Array.from({ length: 30 }, () => engine.step())]
    const x = snapshots.map(({ generation }) => generation)
    const finalBest = snapshots[snapshots.length - 1].best
    const bestSoFar = snapshots.map(({ best }) => best.score)
    const generationBest = snapshots.map(({ population }) => Math.min(...population.map(({ score }) => score)))
    const optimumAt = bestSoFar.indexOf(finalBest.score)
    const later = generationBest.slice(optimumAt + 1)
    const regressions = later.filter((score) => score > finalBest.score).length

    return {
      summary: [
        'Evolve 12 permutations of 8 items for 30 generations, using seeds 17 and 42.',
        `Best displacement went from ${snapshots[0].best.score} to ${finalBest.score}. Best order: [${finalBest.value.join(', ')}].`,
        'The population score can rise while the engine retains the best candidate it has seen.',
      ],
      figures: [
        {
          id: 'permutation-evolution',
          plots: [
            {
              title: `Best so far holds ${finalBest.score} from generation ${optimumAt}, though ${regressions} of ${later.length} later generations do worse`,
              xLabel: 'Generation',
              yLabel: 'Total displacement from sorted order (positions)',
              series: [
                { label: 'Best so far', x, y: bestSoFar, kind: 'step' },
                { label: 'Best in generation', x, y: generationBest, kind: 'scatter' },
              ],
            },
          ],
        },
      ],
    }
  },
}
