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
const SEEDS = [0, 1, 2, 3, 4]

function sortComparisons(graph: Graph): number {
  let comparisons = 0
  const order = Uint32Array.from({ length: graph.edgeCount }, (_edge, index) => index)

  order.sort((left, right) => {
    comparisons += 1
    return graph.edgeW[left] - graph.edgeW[right] || left - right
  })
  return comparisons
}

interface ComparisonRow {
  readonly sort: number
  readonly boruvka: number
  readonly certificate: number
}

function comparisonsPerEdge(vertexCount: number, seed: number): ComparisonRow {
  const graph = randomGraph(vertexCount, EDGES_PER_VERTEX * vertexCount, splitmix32(vertexCount + seed))

  let boruvkaComparisons = 0
  let certificateComparisons = 0
  const expected = boruvka(graph, { onStats: ({ comparisons }) => (boruvkaComparisons = comparisons) }).weight
  const weight = certificateMst(graph, {
    random: splitmix32(1 + seed),
    onStats: ({ comparisons }) => (certificateComparisons = comparisons),
  }).weight

  if (weight !== expected) {
    throw new Error(`certificateMst disagrees with boruvka on ${vertexCount} vertices, seed ${seed}`)
  }

  return {
    sort: sortComparisons(graph) / graph.edgeCount,
    boruvka: boruvkaComparisons / graph.edgeCount,
    certificate: certificateComparisons / graph.edgeCount,
  }
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function comparisonFigure(): { readonly figure: Figure; readonly summary: readonly string[] } {
  const algorithms = ['certificate', 'sort', 'boruvka'] as const
  const rows = LADDER.map((vertexCount) => {
    const samples = SEEDS.map((seed) => comparisonsPerEdge(vertexCount, seed))
    const spread = (key: keyof ComparisonRow) => {
      const values = samples.map((sample) => sample[key])

      return { mean: mean(values), low: Math.min(...values), high: Math.max(...values) }
    }

    return {
      edgeCount: EDGES_PER_VERTEX * vertexCount,
      sort: spread('sort'),
      boruvka: spread('boruvka'),
      certificate: spread('certificate'),
    }
  })
  const edges = rows.map(({ edgeCount }) => edgeCount)
  const first = rows[0]
  const last = rows[rows.length - 1]
  const firstEdges = first.edgeCount.toLocaleString('en-US')
  const lastEdges = last.edgeCount.toLocaleString('en-US')
  const crossingIndex = rows.findIndex((_row, index) =>
    rows.slice(index).every((row) => row.certificate.mean < row.boruvka.mean),
  )
  const crossing = crossingIndex === -1 ? undefined : rows[crossingIndex]
  const overlapping = rows.filter(
    ({ certificate, boruvka: other }) => certificate.low <= other.high && other.low <= certificate.high,
  ).length
  const doublings = Math.log2(last.edgeCount / first.edgeCount)
  const climb = (key: (typeof algorithms)[number]) =>
    `${first[key].mean.toFixed(1)} to ${last[key].mean.toFixed(1)} (+${((last[key].mean - first[key].mean) / doublings).toFixed(2)} per doubling)`
  const labels = {
    certificate: 'Certificate (Khanna, Putterman, Song)',
    sort: "Kruskal's sort",
    boruvka: 'Boruvka',
  } as const

  return {
    summary: [
      `Mean comparisons per edge over ${SEEDS.length} seeded graphs, from ${firstEdges} to ${lastEdges} edges: the certificate algorithm ${climb('certificate')}, Borůvka ${climb('boruvka')}, Kruskal's sort ${climb('sort')}.`,
      crossing === undefined
        ? 'Borůvka averages fewer comparisons than the certificate algorithm at the largest size.'
        : `From ${crossing.edgeCount.toLocaleString('en-US')} edges on, the certificate algorithm averages fewer comparisons than Borůvka.`,
      `The two algorithms' seed ranges overlap at ${overlapping} of ${rows.length} sizes.`,
    ],
    figure: {
      id: 'comparisons-per-edge',
      plots: [
        {
          title:
            crossing === undefined
              ? 'Boruvka averages the fewest comparisons at the largest size'
              : `The certificate algorithm averages the fewest comparisons from ${crossing.edgeCount.toLocaleString('en-US')} edges`,
          xLabel: `Edges in a random graph with ${EDGES_PER_VERTEX} edges per vertex (log scale)`,
          yLabel: `Weight comparisons per edge, mean of ${SEEDS.length} seeds (lower is better)`,
          xScale: 'log',
          series: algorithms.map((key) => ({ label: labels[key], x: edges, y: rows.map((row) => row[key].mean) })),
          bands: algorithms.map((key, colorIndex) => ({
            x: edges,
            lower: rows.map((row) => row[key].low),
            upper: rows.map((row) => row[key].high),
            colorIndex,
          })),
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
