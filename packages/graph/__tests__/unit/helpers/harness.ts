import { type LayoutRows, layoutRows } from '@knotkit/testing'
import fc from 'fast-check'
import { expect, vi } from 'vitest'
import {
  type Adjacency,
  GRAPH_KINDS,
  GRAPH_LAYOUTS,
  type Graph,
  type GraphEdgeTuple,
  type GraphFactory,
  type GraphInvalidInputErrorCode,
  type GraphKind,
  type GraphParseErrorCode,
} from 'src'

/**
 * Every graph layout, as `[kind, factory]` rows labelled by the same `kind` the
 * graph reports. Derived from the package's own tables, so a suite iterating
 * these rows enrolls a new layout without an edit.
 */
export const factories: LayoutRows<GraphKind, GraphFactory> = layoutRows(GRAPH_KINDS, GRAPH_LAYOUTS)

/** Matches a {@link GraphInvalidInputError} carrying `code`. */
export function invalidInput(code: GraphInvalidInputErrorCode): unknown {
  return expect.objectContaining({ packageName: '@knotkit/graph', _tag: 'InvalidInputError', code })
}

/** Matches a `GraphParseError` carrying `code`. */
export function parseFailure(code: GraphParseErrorCode): unknown {
  return expect.objectContaining({ packageName: '@knotkit/graph', _tag: 'ParseError', code })
}

/**
 * Run `body` while `new Int32Array(length)` throws the `RangeError` a runtime
 * out of memory throws, for every allocation `refuse` picks by its length and
 * by its 1-based position among the allocations `body` makes.
 */
export function refusingInt32Arrays<T>(refuse: (length: number, ordinal: number) => boolean, body: () => T): T {
  const Original = globalThis.Int32Array
  let ordinal = 0
  class Refusing extends Original {
    constructor(length: number) {
      ordinal += 1
      if (refuse(length, ordinal)) {
        throw new RangeError('Array buffer allocation failed')
      }
      super(length)
    }
  }

  vi.stubGlobal('Int32Array', Refusing)
  try {
    return body()
  } finally {
    vi.unstubAllGlobals()
  }
}

/** `captureError` captures a thrown error so the assertions that follow run unconditionally. */
export { captureError } from '@knotkit/testing'

/** Everything a graph is built from, as plain data a property can print. */
export interface GraphSpec {
  readonly vertexCount: number
  readonly directed: boolean
  readonly weighted: boolean
  readonly parallelEdges: boolean
  readonly selfLoops: boolean
  readonly edges: readonly GraphEdgeTuple[]
}

/** Whether layout `kind` can hold a graph with `spec`'s flags: the matrix holds one edge per pair. */
export function supports(kind: GraphKind, spec: Pick<GraphSpec, 'parallelEdges'>): boolean {
  return kind !== 'adjacency-matrix' || !spec.parallelEdges
}

/** Build `spec` with `create`. */
export function build(create: GraphFactory, spec: GraphSpec): Graph {
  return create(spec)
}

/** One stored arc in the reference model. */
export type Arc = readonly [vertex: number, weight: number]

/**
 * The reference model: plain arrays of `[vertex, weight]` arcs per vertex,
 * filled by applying the contract's rules one edge at a time, the way the
 * requirements state them rather than the way any layout implements them.
 */
export interface GraphModel {
  readonly spec: GraphSpec
  vertexCount: number
  edgeCount: number
  readonly out: Arc[][]
  readonly into: Arc[][]
}

/** An empty model with `spec`'s flags and vertex count. */
export function emptyModel(spec: GraphSpec): GraphModel {
  return {
    spec,
    vertexCount: spec.vertexCount,
    edgeCount: 0,
    out: Array.from({ length: spec.vertexCount }, () => []),
    into: Array.from({ length: spec.vertexCount }, () => []),
  }
}

/** Build the model of `spec` edge by edge. */
export function modelOf(spec: GraphSpec): GraphModel {
  const model = emptyModel(spec)
  for (const edge of spec.edges) {
    modelAddEdge(model, edge[0], edge[1], edge[2] ?? 1)
  }
  return model
}

/** Insert `arc` after every arc whose vertex is at or below its own, so parallel copies keep insertion order. */
function insertSorted(row: Arc[], arc: Arc): void {
  let position = row.length
  while (position > 0 && row[position - 1][0] > arc[0]) {
    position -= 1
  }
  row.splice(position, 0, arc)
}

/** Apply one `addEdge` to the model; `'PARALLEL_EDGE'` when a simple graph rejects it. Assumes valid endpoints. */
export function modelAddEdge(model: GraphModel, from: number, to: number, weight: number): boolean | 'PARALLEL_EDGE' {
  const { directed, parallelEdges } = model.spec
  const existing = model.out[from].find(([vertex]) => vertex === to)
  if (!parallelEdges && existing !== undefined) {
    return existing[1] === weight ? false : 'PARALLEL_EDGE'
  }

  insertSorted(model.out[from], [to, weight])
  if (directed) {
    insertSorted(model.into[to], [from, weight])
  } else if (from !== to) {
    insertSorted(model.out[to], [from, weight])
  }
  model.edgeCount += 1
  return true
}

/** Remove every arc to `vertex` from `row`. */
function drop(row: Arc[], vertex: number): void {
  for (let index = row.length - 1; index >= 0; index -= 1) {
    if (row[index][0] === vertex) {
      row.splice(index, 1)
    }
  }
}

/** Apply one `deleteEdge` to the model. */
export function modelDeleteEdge(model: GraphModel, from: number, to: number): boolean {
  const { directed } = model.spec
  const copies = model.out[from].filter(([vertex]) => vertex === to).length
  if (copies === 0) {
    return false
  }

  drop(model.out[from], to)
  if (directed) {
    drop(model.into[to], from)
  } else if (from !== to) {
    drop(model.out[to], from)
  }
  model.edgeCount -= copies
  return true
}

/** The model's predecessor row: the reverse row when directed, the row itself otherwise. */
export function modelPredecessors(model: GraphModel, vertex: number): Arc[] {
  return model.spec.directed ? model.into[vertex] : model.out[vertex]
}

/** The model's edges as tuples in canonical order: by source, then row order, undirected edges once with source <= target. */
export function modelEdges(model: GraphModel): Array<[number, number, number]> {
  const edges: Array<[number, number, number]> = []
  for (let source = 0; source < model.vertexCount; source += 1) {
    for (const [target, weight] of model.out[source]) {
      if (!model.spec.directed && target < source) {
        continue
      }
      edges.push([source, target, weight])
    }
  }

  return edges
}

/** A graph's `edges()` as tuples, with weight `1` on an unweighted graph, for comparison with {@link modelEdges}. */
export function edgeTuples(graph: Graph): Array<[number, number, number]> {
  const { sources, targets, weights } = graph.edges()
  return Array.from(sources, (source, index) => [source, targets[index], weights === undefined ? 1 : weights[index]])
}

/** Every `[neighbor, weight]` pair a walk visits, in visit order. */
export function walked(
  walk: (vertex: number, visit: (vertex: number, weight: number) => void) => void,
  vertex: number,
): Arc[] {
  const arcs: Arc[] = []
  walk(vertex, (neighbor, weight) => arcs.push([neighbor, weight]))
  return arcs
}

/**
 * A hand-written {@link Adjacency} over the model, standing in for an implicit
 * graph the package never stored, so algorithm results can be compared against
 * the visitor path.
 */
export function modelAdjacency(model: GraphModel): Adjacency {
  return {
    vertexCount: model.vertexCount,
    directed: model.spec.directed,
    forEachNeighbor: (vertex, visit) => {
      for (const [neighbor, weight] of model.out[vertex]) {
        visit(neighbor, weight)
      }
    },
  }
}

/** A generated flag, or the fixed value a constraint pins. */
function flag(fixed: boolean | undefined): fc.Arbitrary<boolean> {
  return fixed === undefined ? fc.boolean() : fc.constant(fixed)
}

/** Options for {@link graphSpecArbitrary}. */
export interface GraphSpecConstraints {
  readonly maxVertices?: number
  readonly maxEdges?: number
  readonly minWeight?: number
  readonly maxWeight?: number
  readonly directed?: boolean
  readonly weighted?: boolean
  readonly parallelEdges?: boolean
  readonly selfLoops?: boolean
}

/**
 * Generate graph specs every factory accepts, covering every flag
 * combination, duplicated edges in both orientations, and self-loops. On a
 * simple weighted graph a repeated pair reuses its first weight, so the repeat
 * is a no-op rather than a `PARALLEL_EDGE`.
 */
export function graphSpecArbitrary(constraints: GraphSpecConstraints = {}): fc.Arbitrary<GraphSpec> {
  return fc
    .record({
      vertexCount: fc.integer({ min: 0, max: constraints.maxVertices ?? 9 }),
      directed: flag(constraints.directed),
      weighted: flag(constraints.weighted),
      parallelEdges: flag(constraints.parallelEdges),
      selfLoops: flag(constraints.selfLoops),
    })
    .chain((flags) =>
      fc
        .array(
          fc.tuple(
            fc.nat(),
            fc.nat(),
            fc.integer({ min: constraints.minWeight ?? -3, max: constraints.maxWeight ?? 9 }),
          ),
          { maxLength: flags.vertexCount === 0 ? 0 : (constraints.maxEdges ?? 24) },
        )
        .map((raw) => ({ ...flags, edges: sanitize(flags, raw) })),
    )
}

function sanitize(
  flags: Omit<GraphSpec, 'edges'>,
  raw: ReadonlyArray<readonly [number, number, number]>,
): GraphEdgeTuple[] {
  const firstWeight = new Map<string, number>()
  const edges: GraphEdgeTuple[] = []
  for (const [rawFrom, rawTo, rawWeight] of raw) {
    const from = rawFrom % flags.vertexCount
    const to = rawTo % flags.vertexCount
    if (from === to && !flags.selfLoops) {
      continue
    }
    const key = flags.directed ? `${from}>${to}` : `${Math.min(from, to)}-${Math.max(from, to)}`
    const weight = flags.parallelEdges ? rawWeight : (firstWeight.get(key) ?? rawWeight)
    firstWeight.set(key, weight)
    edges.push(flags.weighted ? [from, to, weight] : [from, to])
  }

  return edges
}
