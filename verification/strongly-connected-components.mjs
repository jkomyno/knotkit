import { __GRAPH_LAYOUTS, GRAPH_KINDS, stronglyConnectedComponents } from 'knotkit/graph'

const vertexCount = 3
const pairs = Array.from({ length: vertexCount ** 2 }, (_, index) => [
  Math.floor(index / vertexCount),
  index % vertexCount,
])
const actions = Array.from({ length: 2 ** pairs.length - 1 }, (_, index) => `use directed edge mask ${index + 1}`)

export const stronglyConnectedComponentPlans = GRAPH_KINDS.map((kind) => ({
  pkg: 'graph',
  factory: 'stronglyConnectedComponents',
  kinds: [kind],
  scenario: 'strongly-connected-components',
  model: 'StronglyConnectedComponents',
  actions,
  depth: 1,
  replay([mask = 0]) {
    const graph = __GRAPH_LAYOUTS[kind]({
      vertexCount,
      directed: true,
      weighted: false,
      selfLoops: true,
      edges: pairs.filter((_, index) => (mask & (1 << index)) !== 0),
    })
    const { count, component } = stronglyConnectedComponents(graph)

    return [count, [...component]]
  },
}))
