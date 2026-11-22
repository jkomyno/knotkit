import { solveTime } from '../../scripts/demos/comparison'
import type { Demo } from '../../scripts/demos/types'
import { loadFixtures } from './__tests__/support/fixtures'
import { BitCount, dynamicAllocation, exhaustiveAllocation, greedyAllocation } from './src'

export const demo: Demo = {
  title: 'Bit-width allocation',
  context: 'Give each layer a width while keeping the whole model within its storage budget.',
  build: () => {
    const fixtures = loadFixtures()
    const large = fixtures.find((f) => f.name === 'large')!.load()
    const trap = fixtures.find((f) => f.name === 'upgrade-trap')!.load()
    // Historical mean solve times on the large fixture (Bun 1.4.4, Apple M1 Pro).
    const methods = [
      { method: 'Greedy upgrades', allocation: greedyAllocation(large.problem, large.budget)!, ms: 0.5601 },
      { method: 'Dynamic programming', allocation: dynamicAllocation(large.problem, large.budget)!, ms: 5.5649 },
    ]
    const [greedy, optimal] = methods
    const minimum = trap.problem.layers.reduce(
      (bits, options) => bits + options[0].bits,
      Number(trap.problem.fixedBits),
    )
    const maximum = trap.problem.layers.reduce(
      (bits, options) => bits + options[options.length - 1].bits,
      Number(trap.problem.fixedBits),
    )
    const budgets = Array.from({ length: maximum - minimum + 1 }, (_, i) => BitCount.make(minimum + i))
    const trapGreedy = greedyAllocation(trap.problem, trap.budget)!
    const trapOptimal = exhaustiveAllocation(trap.problem, trap.budget)!
    return {
      summary: [
        `48 layers, ${large.budget} bits available. Dynamic programming finds the minimum predicted loss of ${optimal.allocation.loss} using ${optimal.allocation.bits} bits.`,
        `Greedy uses ${greedy.allocation.bits} bits for loss ${greedy.allocation.loss}. Mean solve time: ${solveTime(greedy.ms).label} greedy, ${solveTime(optimal.ms).label} exact (M1 Pro, Bun 1.4.4).`,
        `On the three-layer example at ${trap.budget} bits, greedy chooses widths [${trapGreedy.widths.join(', ')}] for loss ${trapGreedy.loss}. The optimum is [${trapOptimal.widths.join(', ')}] for loss ${trapOptimal.loss}.`,
      ],
      figures: [
        {
          id: 'allocation-quality-and-time',
          metrics: [
            { title: 'Loss above optimum', unit: 'Predicted loss units (48 layers)', ticks: [0, 5, 10, 15] },
            { title: 'Solve time', unit: 'Mean time (ms, 48 layers)', ticks: [0, 2, 4, 6] },
          ],
          rows: methods.map(({ method, allocation, ms }) => {
            const excess = allocation.loss - optimal.allocation.loss
            return { method, values: [{ value: excess, label: String(excess) }, solveTime(ms)] }
          }),
        },
        {
          id: 'three-layer-budget',
          plots: [
            {
              title: 'Where a greedy upgrade leaves bits unused',
              xLabel: 'Storage budget including overhead (bits)',
              yLabel: 'Predicted loss (lower is better)',
              series: [
                {
                  label: 'Exhaustive optimum',
                  x: budgets,
                  y: budgets.map((b) => exhaustiveAllocation(trap.problem, b)!.loss),
                },
                {
                  label: 'Greedy upgrades',
                  x: budgets,
                  y: budgets.map((b) => greedyAllocation(trap.problem, b)!.loss),
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
