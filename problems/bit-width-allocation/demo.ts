import { solveTime } from '../../scripts/demos/comparison'
import type { Demo } from '../../scripts/demos/types'
import { loadFixtures } from './__tests__/support/fixtures'
import { BitCount, dynamicAllocation, exhaustiveAllocation, greedyAllocation } from './src'
import type { AllocationProblem } from './src'

const SWEEP_POINTS = 40

function bitRange(problem: AllocationProblem): readonly [number, number] {
  let minimum = Number(problem.fixedBits)
  let maximum = minimum

  for (const options of problem.layers) {
    minimum += options[0].bits
    maximum += options[options.length - 1].bits
  }

  return [minimum, maximum]
}

function evenTicks(maximum: number): number[] {
  const raw = maximum / 3
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((multiple) => multiple * magnitude).find((candidate) => candidate >= raw)!

  return Array.from({ length: Math.ceil(maximum / step) + 1 }, (_, index) => Number((index * step).toPrecision(12)))
}

const percent = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format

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
    const [largeMinimum, largeMaximum] = bitRange(large.problem)
    const stride = Math.ceil((largeMaximum - largeMinimum) / SWEEP_POINTS)
    const sweepBudgets = [
      ...new Set([
        ...Array.from({ length: SWEEP_POINTS + 1 }, (_, i) => Math.min(largeMaximum, largeMinimum + i * stride)),
        Number(large.budget),
      ]),
    ].toSorted((left, right) => left - right)
    const excess = sweepBudgets.map((bits) => {
      const budget = BitCount.make(bits)
      const best = dynamicAllocation(large.problem, budget)!.loss

      return (100 * (greedyAllocation(large.problem, budget)!.loss - best)) / best
    })
    const worst = Math.max(...excess)
    const worstBudget = sweepBudgets[excess.indexOf(worst)]
    const exactCount = excess.filter((value) => value === 0).length
    const fixtureExcess = greedy.allocation.loss - optimal.allocation.loss
    const fixturePercent = (100 * fixtureExcess) / optimal.allocation.loss
    const [minimum, maximum] = bitRange(trap.problem)
    const budgets = Array.from({ length: maximum - minimum + 1 }, (_, i) => minimum + i)
    const optimumLoss = budgets.map((b) => exhaustiveAllocation(trap.problem, BitCount.make(b))!.loss)
    const greedyLoss = budgets.map((b) => greedyAllocation(trap.problem, BitCount.make(b))!.loss)
    const misses = budgets.filter((_, i) => greedyLoss[i] !== optimumLoss[i])
    const trapGreedy = greedyAllocation(trap.problem, trap.budget)!
    const trapOptimal = exhaustiveAllocation(trap.problem, trap.budget)!
    const trapBudget = Number(trap.budget)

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
            {
              title: 'Loss above optimum',
              plot: {
                title: `Greedy is optimal at ${exactCount} of ${sweepBudgets.length} budgets, at most ${percent(worst)}% worse`,
                xLabel: 'Storage budget on the 48-layer model (bits)',
                yLabel: 'Greedy loss above the optimum (%)',
                series: [
                  { label: 'Greedy upgrades', x: sweepBudgets, y: excess, kind: 'scatter' },
                  {
                    label: 'Fixture budget',
                    x: [Number(large.budget)],
                    y: [fixturePercent],
                    kind: 'scatter',
                    colorIndex: 1,
                  },
                ],
                legend: false,
                yTicks: [0, 0.5, 1, worst].map((value) => ({ value, label: percent(value) })),
                notes: [
                  {
                    x: worstBudget,
                    y: worst,
                    text: `worst: +${percent(worst)}% at ${worstBudget} bits`,
                    placement: 'left',
                  },
                  {
                    x: Number(large.budget),
                    y: fixturePercent,
                    text: `fixture: +${percent(fixturePercent)}%`,
                    placement: 'left',
                  },
                ],
              },
            },
            {
              title: `Solve time, ${Math.round(optimal.ms / greedy.ms)}× apart`,
              unit: 'Mean ms at the fixture budget (Apple M1 Pro, Bun 1.4.4)',
              ticks: evenTicks(Math.max(...methods.map(({ ms }) => ms))),
            },
          ],
          rows: methods.map(({ method, allocation, ms }) => {
            const above = allocation.loss - optimal.allocation.loss

            return {
              method,
              values: [
                {
                  value: above,
                  label: above === 0 ? 'optimal' : `+${above} (${percent((100 * above) / optimal.allocation.loss)}%)`,
                },
                solveTime(ms),
              ],
            }
          }),
        },
        {
          id: 'three-layer-budget',
          plots: [
            {
              title: `Greedy ties the optimum at ${budgets.length - misses.length} of ${budgets.length} budgets and loses ${trapGreedy.loss - trapOptimal.loss} at ${misses.join(', ')} bits`,
              xLabel: 'Storage budget including overhead (bits)',
              yLabel: 'Predicted loss (lower is better)',
              series: [
                { label: 'Exhaustive optimum', x: budgets, y: optimumLoss, kind: 'step' },
                {
                  label: 'Exhaustive optimum at each budget',
                  x: budgets,
                  y: optimumLoss,
                  kind: 'scatter',
                  colorIndex: 0,
                },
                {
                  label: 'Greedy upgrades',
                  colorIndex: 1,
                  x: misses,
                  y: misses.map((b) => greedyLoss[budgets.indexOf(b)]),
                  kind: 'scatter',
                },
              ],
              legend: false,
              xTicks: budgets.map((value) => ({ value, label: String(value) })),
              notes: [
                {
                  x: trapBudget,
                  y: trapGreedy.loss,
                  text: `greedy [${trapGreedy.widths.join(', ')}]: ${trapGreedy.bits} bits used, loss ${trapGreedy.loss}`,
                  placement: 'right',
                },
                {
                  x: trapBudget,
                  y: trapOptimal.loss,
                  text: `optimum [${trapOptimal.widths.join(', ')}]: ${trapOptimal.bits} bits, loss ${trapOptimal.loss}`,
                  placement: 'left',
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
