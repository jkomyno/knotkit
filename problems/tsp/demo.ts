import { readFileSync } from 'node:fs'
import { splitmix32 } from 'knotkit/prng'
import type { Demo } from '../../scripts/demos/types'
import { LocalSearchAttempts, parseTspInstance, tspEvolution } from './src'

export const demo: Demo = {
  title: 'Evolutionary traveling salesperson',
  context: 'Find a short route that visits each city once and returns to its start.',
  build: () => {
    const instance = parseTspInstance(readFileSync(new URL('./fixtures/sim-grid-B-050.tsp', import.meta.url), 'utf8'))
    const solver = tspEvolution(instance, {
      random: splitmix32(42),
      populationSize: 20,
      offspringSize: 40,
      tournamentSize: 4,
      crossoverRate: 0.8,
      mutationRate: 0.4,
      maxGenerations: 60,
      maxGenerationsWithoutImprovement: 30,
      localSearchInterval: 5,
      localSearchAttempts: LocalSearchAttempts.make(8),
    })
    const history = [solver.snapshot()]
    while (!solver.isComplete()) {
      history.push(solver.step())
    }
    const first = history[0]
    const last = history[history.length - 1]
    const generations = history.map(({ generation }) => generation)
    const { format } = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

    return {
      summary: [
        `Over ${last.generation} generations, mean tour cost fell from ${format(first.meanCost)} to ${format(last.meanCost)}.`,
        `The best tour fell from ${format(first.bestCost)} to ${format(last.bestCost)}. The run uses ${instance.points.length} cities and seed 42.`,
      ],
      figures: [
        {
          id: 'tour-convergence',
          plots: [
            {
              title: 'Tour quality over generations',
              xLabel: 'Generation',
              yLabel: 'Tour cost (TSPLIB units)',
              series: [
                { label: 'Best tour so far', x: generations, y: history.map(({ bestCost }) => bestCost) },
                { label: 'Population mean', x: generations, y: history.map(({ meanCost }) => meanCost) },
              ],
            },
          ],
        },
      ],
    }
  },
}
