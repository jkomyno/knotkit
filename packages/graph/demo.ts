import { __GRAPH_LAYOUTS, GRAPH_KINDS, breadthFirstSearch, dijkstra, gridAdjacency } from 'knotkit/graph'
import type { Demo, DemoResult, Figure } from '../../scripts/demos/types'

const vertexCount = 2048
const degrees = [1, 2, 4, 8, 16, 32, 64, 128, 256]
const rowStorage: Figure = {
  id: 'layout-storage',
  plots: [
    {
      title: 'Buffer size for a fixed directed graph',
      xLabel: 'Mean out-degree (arcs per vertex)',
      yLabel: 'Storage model (KiB)',
      xScale: 'log',
      yScale: 'log',
      series: [
        {
          label: 'Compressed sparse rows',
          x: degrees,
          y: degrees.map((degree) => (4 * (vertexCount + 1) + 4 * vertexCount * degree) / 1024),
        },
        {
          label: 'Adjacency list (both directions)',
          x: degrees,
          y: degrees.map((degree) => (2 * (12 * vertexCount + 4 * vertexCount * degree)) / 1024),
        },
        {
          label: 'Adjacency matrix',
          x: degrees,
          y: degrees.map(() => (4 * vertexCount * Math.ceil(vertexCount / 32)) / 1024),
        },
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
            title: 'Breadth-first search over an implicit grid',
            xLabel: 'Distance from the corner (steps)',
            yLabel: 'Newly reached cells (count)',
            series: [{ label: '5-by-5 grid with three blocked cells', x: steps, y: reachable, kind: 'bar' }],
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
