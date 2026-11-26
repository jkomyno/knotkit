import { eGraph } from 'knotkit/e-graph'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const priceAt = (multiply: number) => (operator: string) => {
  if (operator === '×') {
    return multiply
  }

  return operator === 'x' ? 2 : Number(operator === '+')
}

function build(): DemoResult {
  const graph = eGraph()
  const x = graph.add('x')
  const plusZero = graph.add('+', [x, graph.add('0')])
  const left = [x]
  const right = [plusZero]

  for (let depth = 1; depth <= 6; depth += 1) {
    left.push(graph.add('sin', [left[depth - 1]]))
    right.push(graph.add('sin', [right[depth - 1]]))
  }

  const depths = left.map((_, depth) => depth)
  const equalPairs = (): number[] => {
    let count = 0
    return depths.map((depth) => {
      count += Number(graph.equivalent(left[depth], right[depth]))
      return count
    })
  }

  graph.unite(x, plusZero)
  const after = equalPairs()
  const product = graph.add('×', [graph.add('2'), x])
  const sum = graph.add('+', [x, x])
  const prices = [0, 1, 2, 3, 4, 5, 6]
  const products = prices.map((price) => graph.extract(product, priceAt(price)).cost)
  const sums = prices.map((price) => graph.extract(sum, priceAt(price)).cost)

  graph.unite(product, sum)
  const winners = prices.map((price) => graph.extract(product, priceAt(price)))
  const switchAt = winners.findIndex(({ operator }) => operator === '+')

  return {
    summary: [
      `Declaring x + 0 equal to x also equates all ${after[6] - 1} nested sin pairs.`,
      `Multiplication price 1 selects ${winners[1].operator} (cost ${winners[1].cost}). Price 6 selects ${winners[6].operator} (cost ${winners[6].cost}).`,
      'Prices count each occurrence. Here x costs 2, addition costs 1, and literals cost 0.',
    ],
    figures: [
      {
        id: 'extraction-switch',
        plots: [
          {
            title: `Extraction switches from 2 × x to x + x once × costs more than ${prices[switchAt - 1]}`,
            xLabel: 'Price of one ×',
            yLabel: 'Total cost of each form of twice x (x costs 2, + costs 1)',
            xTicks: prices.map((value) => ({ value, label: String(value) })),
            notes: [
              {
                x: prices[switchAt - 1],
                y: products[switchAt - 1],
                text: `tie at ${products[switchAt - 1]}`,
                placement: 'above',
              },
            ],
            series: [
              { label: '2 × x', x: prices, y: products, colorIndex: 5 },
              { label: 'x + x', x: prices, y: sums, colorIndex: 1 },
              { label: 'Extracted', x: prices, y: winners.map((winner) => winner.cost), colorIndex: 0 },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Propagate one equality and price equivalent expressions',
  context: 'One graph stores equivalent terms. The operator prices determine which finite tree to extract.',
  build,
}
