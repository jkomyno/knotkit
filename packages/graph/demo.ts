import { __GRAPH_LAYOUTS, GRAPH_KINDS, breadthFirstSearch, dijkstra, gridAdjacency } from 'knotkit/graph'
import type { Demo, DemoResult, Figure } from '../../scripts/demos/types'

const vertexCount = 2048
const degrees = [1, 2, 4, 8, 16, 32, 64, 128, 256]
const grouped = new Intl.NumberFormat('en-US').format
const rowsKiB = (degree: number): number => (4 * (vertexCount + 1) + 4 * vertexCount * degree) / 1024
const listKiB = (degree: number): number => (2 * (12 * vertexCount + 4 * vertexCount * degree)) / 1024
const matrixKiB = (4 * vertexCount * Math.ceil(vertexCount / 32)) / 1024
const rowsCrossover = Math.round((matrixKiB - rowsKiB(0)) / (rowsKiB(1) - rowsKiB(0)))
const listCrossover = Math.round((matrixKiB - listKiB(0)) / (listKiB(1) - listKiB(0)))
const argmax = (values: readonly number[]): number => values.indexOf(Math.max(...values))
const density = (degree: number): string => `${((100 * degree) / vertexCount).toFixed(1)}%`
const rowStorage: Figure = {
  id: 'layout-storage',
  plots: [
    {
      title: `At ${grouped(vertexCount)} vertices the bit matrix beats packed rows above ${rowsCrossover} arcs per vertex`,
      xLabel: `Mean out-degree (arcs per vertex); density is degree / ${grouped(vertexCount)}`,
      yLabel: 'Modeled buffer size (KiB)',
      xScale: 'log',
      yScale: 'log',
      xTicks: [1, 4, 16, listCrossover, rowsCrossover, 256].map((value) => ({ value, label: String(value) })),
      yTicks: [16, 64, matrixKiB, 4096].map((value) => ({ value, label: grouped(value) })),
      references: [
        { axis: 'x', value: listCrossover, label: `list ties\nat ${density(listCrossover)}` },
        { axis: 'x', value: rowsCrossover, label: `rows tie\nat ${density(rowsCrossover)}`, labelPosition: 'low' },
      ],
      series: [
        { label: 'Adjacency list (both directions)', x: degrees, y: degrees.map(listKiB), colorIndex: 1 },
        { label: 'Compressed sparse rows', x: degrees, y: degrees.map(rowsKiB), colorIndex: 0 },
        { label: 'Adjacency matrix', x: degrees, y: degrees.map(() => matrixKiB), colorIndex: 5 },
      ],
    },
  ],
}

function routes(): DemoResult {
  const distances = GRAPH_KINDS.map((kind) => {
    const roads = __GRAPH_LAYOUTS[kind]({
      vertexCount: 4,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 3],
        [0, 2, 10],
        [1, 2, 2],
        [2, 3, 5],
      ],
    })
    return dijkstra(roads, { sources: [0] }).distance[3]
  })
  const grid = gridAdjacency({ rows: 5, columns: 5, open: (cell) => cell !== 6 && cell !== 11 && cell !== 16 })
  const fromCorner = breadthFirstSearch(grid, { sources: [grid.cell(0, 0)] })
  const maxDistance = Math.max(...fromCorner.distance)
  const steps = Array.from({ length: maxDistance + 1 }, (_, index) => index)
  const reachable = steps.map((step) => [...fromCorner.distance].filter((distance) => distance === step).length)
  const open = breadthFirstSearch(gridAdjacency({ rows: 5, columns: 5 }), { sources: [0] })
  const openReachable = steps.map((step) => [...open.distance].filter((distance) => distance === step).length)
  const thinned = steps.filter((step) => reachable[step] < openReachable[step])

  return {
    summary: [
      `Dijkstra finds distance ${distances.join(' / ')} across packed rows, list, and matrix on the same weighted edges.`,
      'The storage model counts buffers for fresh, unweighted layouts over 2,048 vertices.',
      `Implicit grid BFS finds ${fromCorner.visitOrder.length} reachable cells without storing edges.`,
    ],
    figures: [
      rowStorage,
      {
        id: 'grid-frontier',
        plots: [
          {
            title: `A 3-cell wall thins the frontier at distances ${thinned[0]}–${thinned.at(-1)}; all ${fromCorner.visitOrder.length} open cells are reached`,
            xLabel: 'Distance from the corner (steps)',
            yLabel: 'Cells first reached at each distance',
            yTicks: [0, 1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) })),
            xTicks: steps.map((value) => ({ value, label: String(value) })),
            legend: false,
            notes: [
              { x: 2, y: reachable[2], text: 'with the wall', placement: 'above', colorIndex: 0 },
              {
                x: steps[argmax(openReachable)],
                y: Math.max(...openReachable),
                text: 'open 5 × 5 grid',
                placement: 'right',
                colorIndex: 5,
              },
            ],
            series: [
              { label: 'With the wall', x: steps, y: reachable, kind: 'bar', colorIndex: 0 },
              { label: 'Open 5 × 5 grid', x: steps, y: openReachable, kind: 'scatter', colorIndex: 5 },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Choosing a graph representation',
  context: 'Graph layouts store the same edges in different ways, which changes their storage and traversal costs.',
  build: routes,
}
