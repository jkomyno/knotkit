import { __GRAPH_LAYOUTS, dijkstra, GRAPH_KINDS } from 'knotkit/graph'

const roads = [
  [0, 1, 1],
  [0, 2, 8],
  [1, 2, 2],
  [0, 3, 50],
  [2, 3, 20],
]
const goals = [1, 2, 3]
const has = (mask, index) => (mask & (1 << index)) !== 0
const actions = Array.from({ length: 255 }, (_, index) => {
  const scenario = index + 1

  return `use road mask ${scenario % 32} and goal mask ${scenario >> 5}`
})

export const dijkstraTargets = GRAPH_KINDS.map((kind) => ({
  pkg: 'graph',
  factory: 'dijkstra',
  kinds: [kind],
  scenario: 'dijkstra-targets',
  model: 'DijkstraTargets',
  actions,
  depth: 1,
  replay([scenario = 0]) {
    const edges = roads.filter((_, index) => has(scenario, index))
    const targets = goals.filter((_, index) => has(scenario >> 5, index))
    const graph = __GRAPH_LAYOUTS[kind]({ vertexCount: 4, directed: true, weighted: true, edges })
    const expanded = new Set()
    const { distance, parent } = dijkstra(graph, {
      sources: [0],
      targets: targets.flatMap((target) => [target, target]),
      cost(from, _to, weight) {
        expanded.add(from)
        return weight
      },
    })

    return [Array.from(distance, (value) => (value === Infinity ? -1 : value)), [...parent], [...expanded].toSorted()]
  },
}))
