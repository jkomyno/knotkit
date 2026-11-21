import { readFileSync } from 'node:fs'
import type { Demo } from '../../scripts/demos/types'
import { DISJOINT_SET_PRESETS, PRIORITY_QUEUE_PRESETS, kruskal, parseGraph, prim } from './src'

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
              title: 'Edges Kruskal checks and keeps',
              xLabel: 'Vertices in the fixture',
              yLabel: 'Edges',
              xScale: 'log',
              yScale: 'log',
              series: [
                { label: 'Edges in input', x: sizes, y: results.map(({ edgeCount }) => edgeCount) },
                { label: 'Union attempts', x: sizes, y: results.map(({ examined }) => examined) },
                {
                  label: 'Edges in the tree',
                  x: sizes,
                  y: results.map(({ treeEdges }) => treeEdges),
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
