import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type Graph, type MstResult, NO_PARENT, parseGraph } from 'src'

function readFixture(path: string): string {
  return readFileSync(path, 'utf8')
}

export type EdgeTriple = readonly [number, number, number]

export function graphOf(vertexCount: number, edges: readonly EdgeTriple[]): Graph {
  return parseGraph(`${vertexCount} ${edges.length}\n${edges.map(([u, v, w]) => `${u} ${v} ${w}`).join('\n')}\n`)
}

export function fixtureGraph(name: string): Graph {
  return parseGraph(readFixture(fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url))))
}

export const SQUARE_EDGES: readonly EdgeTriple[] = [
  [1, 2, 1],
  [2, 3, 3],
  [3, 4, 4],
  [1, 4, 2],
  [1, 3, 9],
]

export const SQUARE_MST_EDGES: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, 3],
  [1, 2],
]

export function treeEdges(result: MstResult): [number, number][] {
  const edges: [number, number][] = []

  for (let vertex = 0; vertex < result.parents.length; vertex += 1) {
    const parent = result.parents[vertex]

    if (parent !== NO_PARENT) {
      edges.push(parent < vertex ? [parent, vertex] : [vertex, parent])
    }
  }

  return edges.toSorted((left, right) => left[0] - right[0] || left[1] - right[1])
}

export function isSpanningTree(graph: Graph, result: MstResult): boolean {
  const { parents } = result
  const { vertexCount } = graph

  if (parents.length !== vertexCount) {
    return false
  }

  const roots = [...parents].filter((parent) => parent === NO_PARENT)

  if (roots.length !== 1 || treeEdges(result).length !== vertexCount - 1) {
    return false
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    let steps = 0
    let current = vertex

    while (parents[current] !== NO_PARENT) {
      current = parents[current]
      steps += 1

      if (steps > vertexCount) {
        return false
      }
    }
  }

  return true
}

export function hasConsistentWeight(graph: Graph, result: MstResult): boolean {
  let total = 0

  for (const [u, v] of treeEdges(result)) {
    let lightest = Number.POSITIVE_INFINITY

    for (let slot = graph.offsets[u]; slot < graph.offsets[u + 1]; slot += 1) {
      if (graph.targets[slot] === v && graph.weights[slot] < lightest) {
        lightest = graph.weights[slot]
      }
    }

    if (lightest === Number.POSITIVE_INFINITY) {
      return false
    }

    total += lightest
  }

  return total === result.weight
}
