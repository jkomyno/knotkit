import { adjacencyListGraph } from 'knotkit/graph'

/** A graph that grows as you discover it: add vertices and edges after construction. */
export default function example(): unknown[] {
  const roads = adjacencyListGraph({ vertexCount: 2, directed: false, weighted: true })
  const town = roads.addVertex()

  return [town, roads.addEdge(0, town, 7), roads.addEdge(town, 0, 7), roads.deleteEdge(0, town), roads.edgeCount]
}
