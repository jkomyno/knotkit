import { readFileSync } from 'node:fs'
import { splitmix32 } from 'knotkit/prng'
import type { Demo, Figure } from '../../scripts/demos/types'
import {
  DISJOINT_SET_PRESETS,
  PRIORITY_QUEUE_PRESETS,
  boruvka,
  certificateMst,
  kruskal,
  parseGraph,
  prim,
  randomGraph,
  type Graph,
} from './src'

const EDGES_PER_VERTEX = 16
const LADDER = [500, 1_000, 2_000, 4_000, 8_000, 16_000]

function sortComparisons(graph: Graph): number {
  let comparisons = 0
  const order = Uint32Array.from({ length: graph.edgeCount }, (_edge, index) => index)
  order.sort((left, right) => {
    comparisons += 1
    return graph.edgeW[left] - graph.edgeW[right] || left - right
  })
  return comparisons
}

function comparisonFigure(): { readonly figure: Figure; readonly summary: readonly string[] } {
  const rows = LADDER.map((vertexCount) => {
    const graph = randomGraph(vertexCount, EDGES_PER_VERTEX * vertexCount, splitmix32(vertexCount))
    let boruvkaComparisons = 0
    let certificateComparisons = 0
    const expected = boruvka(graph, { onStats: ({ comparisons }) => (boruvkaComparisons = comparisons) }).weight
    const weight = certificateMst(graph, {
      random: splitmix32(1),
      onStats: ({ comparisons }) => (certificateComparisons = comparisons),
    }).weight

    if (weight !== expected) {
      throw new Error(`certificateMst disagrees with boruvka on ${vertexCount} vertices`)
    }

    return {
      edgeCount: graph.edgeCount,
      sort: sortComparisons(graph) / graph.edgeCount,
      boruvka: boruvkaComparisons / graph.edgeCount,
      certificate: certificateComparisons / graph.edgeCount,
    }
  })
  const edges = rows.map(({ edgeCount }) => edgeCount)
  const last = rows[rows.length - 1]
  const lastEdges = last.edgeCount.toLocaleString('en-US')
  const crossingIndex = rows.findIndex((_row, index) => rows.slice(index).every((row) => row.certificate < row.boruvka))
  const crossing = crossingIndex === -1 ? undefined : rows[crossingIndex]

  return {
    summary: [
      `At ${lastEdges} edges, comparisons per edge are ${last.certificate.toFixed(1)} for the certificate algorithm, ${last.boruvka.toFixed(1)} for Borůvka, and ${last.sort.toFixed(1)} for Kruskal's sort.`,
      crossing === undefined
        ? `Borůvka uses fewer at every size: ${last.boruvka.toFixed(1)} per edge against ${last.certificate.toFixed(1)} at ${lastEdges} edges.`
        : `From ${crossing.edgeCount.toLocaleString('en-US')} edges on, the certificate algorithm makes fewer comparisons than Borůvka: ${last.certificate.toFixed(1)} per edge against ${last.boruvka.toFixed(1)} at ${lastEdges} edges.`,
    ],
    figure: {
      id: 'comparisons-per-edge',
      plots: [
        {
          title:
            crossing === undefined
              ? `Boruvka makes the fewest comparisons at every size`
              : `The certificate algorithm makes the fewest comparisons from ${crossing.edgeCount.toLocaleString('en-US')} edges`,
          xLabel: `Edges in a random graph with ${EDGES_PER_VERTEX} edges per vertex (log scale)`,
          yLabel: 'Weight comparisons per edge (lower is better)',
          xScale: 'log',
          series: [
            { label: 'Certificate (Khanna, Putterman, Song)', x: edges, y: rows.map(({ certificate }) => certificate) },
            { label: "Kruskal's sort", x: edges, y: rows.map(({ sort }) => sort) },
            { label: 'Boruvka', x: edges, y: rows.map((row) => row.boruvka) },
          ],
        },
      ],
    },
  }
}

function percent(value: number): string {
  return `${Math.round(value)}%`
}

export const demo: Demo = {
  title: 'Minimum spanning tree',
  context:
    'A minimum spanning tree connects all vertices at the lowest total edge weight, without cycles. A 2026 result proves O(m) weight comparisons suffice.',
  build: () => {
    const comparisons = comparisonFigure()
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
        ...comparisons.summary,
        `On the 10-vertex fixture, Prim returns ${first.primWeight} and Kruskal returns ${first.kruskalWeight}.`,
        'Kruskal examines sorted edges until it has a spanning tree.',
        'Each failed union leaves the component count unchanged.',
      ],
      figures: [
        comparisons.figure,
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
