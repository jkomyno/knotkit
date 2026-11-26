import { assertVertex } from './internal/validation'

/** The part of a search result {@link path} reads: a distance and a parent per vertex. */
export interface PathSource {
  /** `-1` or `Infinity` marks an unreached vertex, as `breadthFirstSearch` and `dijkstra` write it. */
  readonly distance: Int32Array | Float64Array
  /** The vertex each one was reached from, `-1` at a source. */
  readonly parent: Int32Array
}

/**
 * The vertices of the path a search found from a source to `target`, source
 * first, or `undefined` when the search never reached `target`. `O(path length)`.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `target` is outside the result.
 *
 * @example
 * ```ts
 * path(breadthFirstSearch(graph, { sources: [0] }), 5) // Int32Array [0, 2, 5]
 * ```
 */
export function path(result: PathSource, target: number): Int32Array | undefined {
  const { distance, parent } = result

  assertVertex(target, parent.length, 'path')
  const reached = distance[target]

  if (reached === -1 || reached === Infinity) {
    return undefined
  }

  const reversed: number[] = []

  for (let vertex = target; vertex !== -1 && reversed.length < parent.length; vertex = parent[vertex]) {
    reversed.push(vertex)
  }

  return Int32Array.from(reversed.toReversed())
}
