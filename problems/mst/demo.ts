import { readFileSync } from 'node:fs'
import type { Demo } from '../../scripts/demos/types'
import { DISJOINT_SET_PRESETS, PRIORITY_QUEUE_PRESETS, kruskal, parseGraph, prim } from './src'

function percent(value: number): string {
  return `${Math.round(value)}%`
}

export const demo: Demo = {
  title: 'Minimum spanning tree',
  context: 'A minimum spanning tree connects all vertices at the lowest total edge weight, without cycles.',
  build: () => {
    const fixtures = ['1_10', '7_20', '10_40', '13_80', '17_100', '21_200', '29_800', '33_1000']
    const results = fixtures.map((fixture, index) => {
      const graph = parseGraph(readFileSync(new URL(`./fixtures/input_random_${fixture}.txt`, import.meta.url), 'utf8'))
      let examined = 0
      const tree = kruskal(graph, {
        disjointSet: (size) => {
          const components = DISJOINT_SET_PRESETS.indexed(size)
          return {
            ...components,
            get setCount() {
              return components.setCount
            },
            unite: (left, right) => {
              examined += 1
              return components.unite(left, right)
            },
          }
        },
      })
      const primWeight = index === 0 ? prim(graph, { priorityQueue: PRIORITY_QUEUE_PRESETS['k=4'] }).weight : undefined
      return {
        vertexCount: graph.vertexCount,
        edgeCount: graph.edgeCount,
        examined,
        treeEdges: tree.parents.length - 1,
        kruskalWeight: tree.weight,
        primWeight,
      }
    })
    const first = results[0]
    const sizes = results.map(({ vertexCount }) => vertexCount)
    const share = (part: (result: (typeof results)[number]) => number): number[] =>
      results.map((result) => (100 * part(result)) / result.edgeCount)
    const kept = share(({ treeEdges }) => treeEdges)
    const rejected = share(({ examined, treeEdges }) => examined - treeEdges)
    const skipped = share(({ examined, edgeCount }) => edgeCount - examined)
    const last = results.length - 1
    const mostSkipped = skipped.indexOf(Math.max(...skipped))

    return {
      summary: [
        `On the 10-vertex fixture, Prim returns ${first.primWeight} and Kruskal returns ${first.kruskalWeight}.`,
        'Kruskal examines sorted edges until it has a spanning tree.',
        'Each failed union leaves the component count unchanged.',
      ],
      figures: [
        {
          id: 'kruskal-edge-work',
          plots: [
            {
              title: `At ${sizes[last].toLocaleString('en-US')} vertices, Kruskal keeps ${percent(kept[last])}, rejects ${percent(rejected[last])}, skips ${percent(skipped[last])} of edges`,
              xLabel: 'Vertices in the fixture (log scale)',
              yLabel: 'Share of the input edges (%)',
              xScale: 'log',
              yLimits: [-4, 100],
              yTicks: [0, 25, 50, 75, 100].map((value) => ({ value, label: String(value) })),
              series: [
                { label: 'Kept in the tree', x: sizes, y: kept },
                { label: 'Rejected: would close a cycle', x: sizes, y: rejected },
                { label: 'Never examined', x: sizes, y: skipped, colorIndex: 5 },
              ],
              notes: [
                {
                  x: sizes[mostSkipped],
                  y: skipped[mostSkipped],
                  text: `${results[mostSkipped].edgeCount - results[mostSkipped].examined} of ${results[mostSkipped].edgeCount} edges left unexamined`,
                  placement: 'above',
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
