import {
  __GRAPH_LAYOUTS,
  GRAPH_KINDS,
  breadthFirstSearch,
  compressedSparseRowGraph,
  dijkstra,
  type GraphEdgeTuple,
  gridAdjacency,
  stronglyConnectedComponents,
} from 'knotkit/graph'
import { readRange, readSelect } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, Figure, RangeInput, SelectInput } from '../../scripts/demos/types'

const degrees = [1, 2, 4, 8, 16, 32, 64, 128, 256]
const vertexCountInput: RangeInput = {
  kind: 'range',
  id: 'vertices',
  label: 'Vertices',
  min: 512,
  max: 4096,
  step: 1,
  value: 2048,
  scale: 'power-of-two',
}
const parserBackEdge: SelectInput = {
  kind: 'select',
  id: 'parserBackEdge',
  label: 'Parser back edge',
  options: [
    { value: 'absent', label: 'No back edge' },
    { value: 'present', label: 'Parser is also a prerequisite of types' },
  ],
  value: 'absent',
}
const grouped = new Intl.NumberFormat('en-US').format
const argmax = (values: readonly number[]): number => values.indexOf(Math.max(...values))
const sortedTicks = (values: readonly number[]): readonly number[] =>
  Array.from(new Set(values)).toSorted((left, right) => left - right)
const density = (degree: number, vertexCount: number): string => `${((100 * degree) / vertexCount).toFixed(1)}%`

/** Sizes are counted, not allocated: `degree` arcs for each of `vertexCount` vertices. */
function rowStorage(vertexCount: number): Figure {
  const rowsKiB = (degree: number): number => (4 * (vertexCount + 1) + 4 * vertexCount * degree) / 1024
  const listKiB = (degree: number): number => (2 * (12 * vertexCount + 4 * vertexCount * degree)) / 1024
  const matrixKiB = (4 * vertexCount * Math.ceil(vertexCount / 32)) / 1024
  const rowsCrossover = Math.round((matrixKiB - rowsKiB(0)) / (rowsKiB(1) - rowsKiB(0)))
  const listCrossover = Math.round((matrixKiB - listKiB(0)) / (listKiB(1) - listKiB(0)))

  return {
    id: 'layout-storage',
    plots: [
      {
        title: `At ${grouped(vertexCount)} vertices the bit matrix beats packed rows above ${rowsCrossover} arcs per vertex`,
        xLabel: `Mean out-degree (arcs per vertex); density is degree / ${grouped(vertexCount)}`,
        yLabel: 'Modeled buffer size (KiB)',
        xScale: 'log',
        yScale: 'log',
        xTicks: sortedTicks([1, 4, 16, listCrossover, rowsCrossover, degrees.at(-1) ?? 256]).map((value) => ({
          value,
          label: String(value),
        })),
        yTicks: sortedTicks([matrixKiB / 32, matrixKiB / 8, matrixKiB, matrixKiB * 8]).map((value) => ({
          value,
          label: grouped(value),
        })),
        references: [
          { axis: 'x', value: listCrossover, label: `list ties\nat ${density(listCrossover, vertexCount)}` },
          {
            axis: 'x',
            value: rowsCrossover,
            label: `rows tie\nat ${density(rowsCrossover, vertexCount)}`,
            labelPosition: 'low',
          },
        ],
        series: [
          { label: 'Adjacency list (both directions)', x: degrees, y: degrees.map(listKiB), colorIndex: 1 },
          { label: 'Compressed sparse rows', x: degrees, y: degrees.map(rowsKiB), colorIndex: 0 },
          { label: 'Adjacency matrix', x: degrees, y: degrees.map(() => matrixKiB), colorIndex: 5 },
        ],
      },
    ],
  }
}

function buildGroups(values?: DemoValues): { readonly summary: string; readonly figure: Figure } {
  const modules = ['types', 'schema', 'parser', 'api']
  const edges: GraphEdgeTuple[] = [
    [0, 1],
    [1, 0],
    [1, 2],
    [2, 3],
  ]

  if (readSelect(parserBackEdge, values) === 'present') {
    edges.push([2, 0])
  }

  const graph = compressedSparseRowGraph({ vertexCount: modules.length, directed: true, weighted: false, edges })
  const { count, component } = stronglyConnectedComponents(graph)
  const groups = Array.from({ length: count }, (): string[] => [])

  for (const [vertex, name] of modules.entries()) {
    groups[component[vertex]].push(name)
  }

  const positions = groups.map((_, index) => index + 1)

  return {
    summary: `Build ${count} groups in order: ${groups.map((group) => group.join(' + ')).join(' → ')}.`,
    figure: {
      id: 'build-groups',
      plots: [
        {
          title: `${modules.length} modules form ${count} build groups`,
          xLabel: 'Build order',
          yLabel: 'Modules per group',
          xTicks: positions.map((value, index) => ({ value, label: groups[index].join(' + ') })),
          yTicks: [0, 1, 2, 3].map((value) => ({ value, label: String(value) })),
          yLimits: [0, 3.5],
          legend: false,
          series: [
            { label: 'Modules', x: positions, y: groups.map(({ length }) => length), kind: 'bar', colorIndex: 0 },
          ],
        },
      ],
    },
  }
}

function routes(values?: DemoValues): DemoResult {
  const vertexCount = readRange(vertexCountInput, values)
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
  const groups = buildGroups(values)

  return {
    summary: [
      `Dijkstra finds distance ${distances.join(' / ')} across packed rows, list, and matrix on the same weighted edges.`,
      `The storage model counts buffers for fresh, unweighted layouts over ${grouped(vertexCount)} vertices.`,
      `Implicit grid BFS finds ${fromCorner.visitOrder.length} reachable cells without storing edges.`,
      groups.summary,
    ],
    figures: [
      rowStorage(vertexCount),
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
      groups.figure,
    ],
  }
}

export const demo: Demo = {
  title: 'Routes, storage, and build dependencies',
  context: 'Compare graph layouts and group circular build dependencies.',
  inputs: [vertexCountInput, parserBackEdge],
  build: routes,
}
