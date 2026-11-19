import {
  DISJOINT_SET_PRESETS,
  type Graph,
  type MstResult,
  PRIORITY_QUEUE_PRESETS,
  kruskal,
  kruskalNaive,
  prim,
} from 'src'

/** One benchmarked variant: a label and the solver call it stands for. */
export type Solver = readonly [label: string, solve: (graph: Graph) => MstResult]

/**
 * Every injected variant this package ships: Prim over each priority-queue
 * layout, Kruskal over each disjoint-set layout. Derived from the preset
 * tables rather than listed by hand, so adding a layout to `injectables.ts`
 * enrolls it in every suite that iterates this list.
 */
export const SOLVERS: readonly Solver[] = [
  ...Object.entries(PRIORITY_QUEUE_PRESETS).map(([label, priorityQueue]): Solver => [
    `prim/${label}`,
    (graph) => prim(graph, { priorityQueue }),
  ]),
  ...Object.entries(DISJOINT_SET_PRESETS).map(([label, disjointSet]): Solver => [
    `kruskal/${label}`,
    (graph) => kruskal(graph, { disjointSet }),
  ]),
]

/** The naive baseline, kept separate because it is the reference model rather than a variant. */
export const NAIVE_SOLVER: Solver = ['kruskal/naive', kruskalNaive]
