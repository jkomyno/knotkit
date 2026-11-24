import { splitmix32 } from 'knotkit/prng'
import {
  DISJOINT_SET_PRESETS,
  boruvka,
  certificateMst,
  type Graph,
  type MstResult,
  PRIORITY_QUEUE_PRESETS,
  kruskal,
  kruskalNaive,
  prim,
  priorityQueuePresets,
} from 'src'

export type Solver = readonly [label: string, solve: (graph: Graph) => MstResult]

export const SOLVERS: readonly Solver[] = [
  ...Object.entries(PRIORITY_QUEUE_PRESETS).map(([label, priorityQueue]): Solver => [
    `prim/${label}`,
    (graph) => prim(graph, { priorityQueue }),
  ]),
  [
    'prim/dense-integer',
    (graph) => prim(graph, { priorityQueue: priorityQueuePresets(graph.vertexCount)['dense-integer'] }),
  ],
  ...Object.entries(DISJOINT_SET_PRESETS).map(([label, disjointSet]): Solver => [
    `kruskal/${label}`,
    (graph) => kruskal(graph, { disjointSet }),
  ]),
  ['boruvka', (graph) => boruvka(graph)],
  ['certificate', (graph) => certificateMst(graph, { random: splitmix32(graph.edgeCount) })],
]

export const NAIVE_SOLVER: Solver = ['kruskal/naive', kruskalNaive]
