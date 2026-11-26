import { readFileSync } from 'node:fs'
import { splitmix32 } from 'knotkit/prng'
import type { Demo, Series } from '../../scripts/demos/types'
import { LocalSearchAttempts, type Tour, parseTspInstance, tspEvolution } from './src'

type Edge = readonly [number, number]

function edgesOf(tour: Tour): Edge[] {
  return tour.map((city, index) => {
    const next = tour[(index + 1) % tour.length]

    return city < next ? [city, next] : [next, city]
  })
}

function missingFrom(edges: readonly Edge[], other: readonly Edge[]): Edge[] {
  const present = new Set(other.map(([left, right]) => `${left}-${right}`))

  return edges.filter(([left, right]) => !present.has(`${left}-${right}`))
}

export const demo: Demo = {
  title: 'Evolutionary traveling salesperson',
  context: 'Find a short route that visits each city once and returns to its start.',
  build: () => {
    const instance = parseTspInstance(readFileSync(new URL('./fixtures/sim-grid-B-050.tsp', import.meta.url), 'utf8'))
    const populationSize = 20
    const solver = tspEvolution(instance, {
      random: splitmix32(42),
      populationSize,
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
    const collapsed = history.find(({ worstCost, bestCost }) => worstCost === bestCost) ?? last
    const improved =
      history.findLast(({ bestCost }, index) => index > 0 && bestCost < history[index - 1].bestCost) ?? first
    const yLimits = [last.bestCost - 1.5 * (first.bestCost - last.bestCost), last.bestCost * 1.12] as const
    const entering = history.find(({ meanCost }) => meanCost <= yLimits[1]) ?? last
    const gain = (100 * (first.bestCost - last.bestCost)) / first.bestCost
    const { points } = instance
    const segment = ([from, to]: Edge, label: string, colorIndex: number): Series => ({
      label,
      x: [points[from].x, points[to].x],
      y: [points[from].y, points[to].y],
      colorIndex,
    })
    const finalEdges = edgesOf(last.bestTour)
    const added = missingFrom(finalEdges, edgesOf(first.bestTour))
    const dropped = missingFrom(edgesOf(first.bestTour), finalEdges)
    const middle = ([from, to]: Edge): { x: number; y: number } => ({
      x: (points[from].x + points[to].x) / 2,
      y: (points[from].y + points[to].y) / 2,
    })
    const closed = [...last.bestTour, last.bestTour[0]]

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
              title: `All ${populationSize} tours first cost the same at generation ${collapsed.generation}`,
              xLabel: `Generation (the run stops after ${last.generationsWithoutImprovement} without improvement)`,
              yLabel: 'Tour cost (TSPLIB units)',
              legend: false,
              yLimits,
              yTicks: [last.bestCost, first.bestCost, 7000].map((value) => ({ value, label: format(value) })),
              bands: [
                {
                  x: generations,
                  lower: history.map(({ bestCost }) => bestCost),
                  upper: history.map(({ worstCost }) => worstCost),
                  colorIndex: 1,
                },
              ],
              notes: [
                {
                  x: entering.generation,
                  y: entering.meanCost,
                  text: `mean, from ${format(first.meanCost)} off scale`,
                  placement: 'right',
                },
                {
                  x: collapsed.generation - 1,
                  y: history[collapsed.generation - 1].worstCost,
                  text: 'worst tour',
                  placement: 'right',
                },
                {
                  x: improved.generation,
                  y: improved.bestCost,
                  text: `best so far improves once, −${gain.toFixed(1)}%`,
                  placement: 'below',
                },
              ],
              series: [
                { label: 'Population mean', x: generations, y: history.map(({ meanCost }) => meanCost), colorIndex: 1 },
                {
                  label: 'Best tour so far',
                  kind: 'step',
                  x: generations,
                  y: history.map(({ bestCost }) => bestCost),
                  colorIndex: 0,
                },
              ],
            },
            {
              title: `Generation ${improved.generation} swaps ${added.length} edges: ${format(first.bestCost)} → ${format(last.bestCost)}`,
              xLabel: 'City x',
              yLabel: 'City y',
              legend: false,
              aspect: 'equal',
              notes: [
                { ...middle(added[0]), text: added.length === 1 ? 'new edge' : 'new edges', placement: 'left' },
                {
                  ...middle(dropped[0]),
                  text: dropped.length === 1 ? 'dropped edge' : 'dropped edges',
                  placement: 'below',
                },
              ],
              series: [
                {
                  label: 'Final tour',
                  x: closed.map((city) => points[city].x),
                  y: closed.map((city) => points[city].y),
                  colorIndex: 5,
                },
                ...dropped.map((edge) => segment(edge, 'Dropped edge', 1)),
                ...added.map((edge) => segment(edge, 'New edge', 0)),
                {
                  label: 'City',
                  kind: 'scatter',
                  x: points.map(({ x }) => x),
                  y: points.map(({ y }) => y),
                  colorIndex: 5,
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
