/**
 * The storage layouts this package constructs, in the order the README and the
 * capability record recommend them.
 *
 * `compressed-sparse-row` is first: an edge set known up front is the common
 * case, and it is smaller than the adjacency list. At degree 10 it takes 4.2
 * bytes per stored arc undirected and 4.4 directed, against the list's 4.6 and
 * 5.2, and a directed list stores every edge twice. Search speed no longer
 * separates the two: in the package's breadth-first-search benchmark at
 * 100,000 vertices, the median adjacency-list search ran within 1.3 times of
 * packed rows at degrees 1.3, 10, and 100 on JSC and V8, and within 1.11 times
 * from degree 10 up. `adjacency-list` is
 * the one mutable kind, for edges that arrive after construction.
 * `adjacency-matrix` is for a small, dense, simple graph probed with
 * `hasEdge`. `floydWarshall` runs on every layout, so an all-pairs question
 * does not pick one.
 */
export const GRAPH_KINDS: readonly ['compressed-sparse-row', 'adjacency-list', 'adjacency-matrix'] = Object.freeze([
  'compressed-sparse-row',
  'adjacency-list',
  'adjacency-matrix',
])

/** The storage layout a {@link Graph} reports. */
export type GraphKind = (typeof GRAPH_KINDS)[number]

/**
 * The largest vertex count any graph accepts: `2 ** 31 - 1`, so every vertex
 * fits an `Int32Array` slot and every result array can be indexed by vertex.
 */
export const GRAPH_MAX_VERTEX_COUNT: number = 2 ** 31 - 1

/**
 * The largest dense `n × n` buffer this package allocates, in bytes: `2 ** 28`
 * (256 MiB). It bounds `adjacencyMatrixGraph` and `floydWarshall`.
 */
export const GRAPH_MAX_MATRIX_BYTES: number = 2 ** 28

/**
 * The smallest record every algorithm reads: how many vertices there are,
 * whether edges have a direction, and a walk over one vertex's neighbors.
 *
 * Every {@link Graph} is one, `gridAdjacency` returns one, and a caller can
 * write one by hand for a graph it never stores, such as the words one letter
 * apart from a given word.
 */
export interface Adjacency {
  /** Vertices are the integers `0 … vertexCount - 1`. */
  readonly vertexCount: number
  /** Whether an edge from `u` to `v` leaves `v` without a way back to `u`. */
  readonly directed: boolean
  /**
   * Call `visit(neighbor, weight)` once per stored edge out of `vertex`, in
   * ascending neighbor id, with parallel copies in insertion order. An
   * unweighted edge reports weight `1`. A hand-written adjacency reports a
   * finite number: an algorithm reading it throws `INVALID_VERTEX` for a
   * neighbor outside the graph and `INVALID_WEIGHT` for any other weight.
   *
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `vertex` is not in `0 … vertexCount - 1`.
   */
  readonly forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void) => void
}

/**
 * Every edge of a graph as three parallel columns: edge `i` runs from
 * `sources[i]` to `targets[i]` with weight `weights[i]`.
 *
 * `weights` is present exactly when the graph is weighted. The same record is
 * accepted back as `GraphOptions.edges`, so converting between layouts never
 * builds a tuple.
 */
export interface GraphEdges {
  readonly sources: Int32Array
  readonly targets: Int32Array
  readonly weights: Float64Array | undefined
}

/** One edge as a tuple: `[from, to]` on an unweighted graph, `[from, to, weight]` on a weighted one. */
export type GraphEdgeTuple = readonly [from: number, to: number] | readonly [from: number, to: number, weight: number]

/**
 * The options every graph factory accepts, whatever its layout, so
 * `__GRAPH_LAYOUTS[kind](options)` constructs any of them.
 */
export interface GraphOptions {
  /** Vertices are the integers `0 … vertexCount - 1`. For 1-based input, pass `n + 1` and leave vertex `0` isolated. */
  readonly vertexCount: number
  /** Required: guessing it wrong changes every answer. */
  readonly directed: boolean
  /** Required: a weighted graph needs a weight on every edge, and an unweighted graph rejects one. */
  readonly weighted: boolean
  /** Keep every copy of a repeated edge. Defaults to `false`, where a repeated edge with the same weight is a no-op. */
  readonly parallelEdges?: boolean
  /** Allow an edge from a vertex to itself. Defaults to `false`. */
  readonly selfLoops?: boolean
  /**
   * Edges to add, in order, as `[from, to]` or `[from, to, weight]` tuples or
   * as the columns a graph's `edges()` returns. On an undirected graph `[u, v]`
   * and `[v, u]` are the same edge.
   */
  readonly edges?: Iterable<GraphEdgeTuple> | GraphEdges
}

/**
 * The members every layout shares. Not exported: a caller names {@link Graph},
 * or one layout's interface once `kind` has narrowed it.
 *
 * Every member is declared in property syntax so `strictFunctionTypes` keeps
 * parameters contravariant, as in `knotkit/deque`.
 */
interface GraphSurface extends Adjacency {
  /** The storage layout: `'adjacency-list'`, `'compressed-sparse-row'`, or `'adjacency-matrix'`. */
  readonly kind: GraphKind
  /** Whether every edge stores a weight. */
  readonly weighted: boolean
  /** Whether repeated edges between the same endpoints are kept as separate copies. */
  readonly parallelEdges: boolean
  /** Whether an edge may join a vertex to itself. */
  readonly selfLoops: boolean
  /** Number of stored edges, each undirected edge and each self-loop counted once. */
  readonly edgeCount: number
  /**
   * Whether an edge runs from `from` to `to`. Total: returns `false` for an
   * endpoint outside the graph instead of throwing.
   */
  readonly hasEdge: (from: number, to: number) => boolean
  /**
   * How many stored edges leave `vertex`, parallel copies included and a
   * self-loop counted once.
   *
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `vertex` is outside the graph.
   */
  readonly outDegree: (vertex: number) => number
  /**
   * How many stored edges enter `vertex`. Equal to {@link outDegree} on an undirected graph.
   *
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `vertex` is outside the graph.
   */
  readonly inDegree: (vertex: number) => number
  /**
   * Call `visit(predecessor, weight)` once per stored edge into `vertex`, in
   * ascending predecessor id. On an undirected graph this walks the same row as
   * {@link forEachNeighbor}.
   *
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `vertex` is outside the graph.
   */
  readonly forEachPredecessor: (vertex: number, visit: (predecessor: number, weight: number) => void) => void
  /**
   * The neighbors of `vertex` as a fresh `Int32Array`, in the order
   * {@link forEachNeighbor} visits them. Writing to it never changes the graph.
   *
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `vertex` is outside the graph.
   */
  readonly neighbors: (vertex: number) => Int32Array
  /**
   * Every edge as fresh columns, ordered by source and then by row order. An
   * undirected edge appears once, with `source <= target`.
   */
  readonly edges: () => GraphEdges
}

/** The `compressed-sparse-row` layout: immutable packed rows, what `compressedSparseRowGraph` returns. */
export interface CompressedSparseRowGraph extends GraphSurface {
  readonly kind: 'compressed-sparse-row'
}

/** The `adjacency-matrix` layout: an immutable dense matrix, what `adjacencyMatrixGraph` returns. */
export interface AdjacencyMatrixGraph extends GraphSurface {
  readonly kind: 'adjacency-matrix'
}

/**
 * A {@link Graph} that grows: the `adjacency-list` layout, what
 * `adjacencyListGraph` returns. No other layout has these members, so calling
 * a mutator on an immutable graph is a type error.
 */
export interface MutableGraph extends GraphSurface {
  readonly kind: 'adjacency-list'
  /**
   * Add an isolated vertex. `O(1)` amortized.
   *
   * @returns The new vertex, which is the old `vertexCount`.
   * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED` past `GRAPH_MAX_VERTEX_COUNT`.
   */
  readonly addVertex: () => number
  /**
   * Add an edge. `O(log d + d)`, where `d` is the endpoint's degree, because
   * the row stays sorted.
   *
   * @returns `true` when an edge was added; `false` when the graph is simple
   * and already holds the same edge with the same weight.
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX`, `MISSING_WEIGHT`,
   * `UNEXPECTED_WEIGHT`, `INVALID_WEIGHT`, `SELF_LOOP`, or `PARALLEL_EDGE`.
   */
  readonly addEdge: (from: number, to: number, weight?: number) => boolean
  /**
   * Delete every copy of the edge from `from` to `to`.
   *
   * @returns Whether any copy existed.
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when an endpoint is outside the graph.
   */
  readonly deleteEdge: (from: number, to: number) => boolean
}

/**
 * A graph over the vertices `0 … vertexCount - 1`, in one of three storage
 * layouts that answer every shared member identically.
 *
 * Every layout walks a vertex's neighbors in ascending id, so swapping the
 * layout changes the cost of an answer and never the answer: search results,
 * parents, and tie-breaks included.
 *
 * A union discriminated by `kind`: testing `graph.kind === 'adjacency-list'`
 * narrows it to {@link MutableGraph} and its mutators, which is how a graph
 * from `deserializeGraph` regains them.
 */
export type Graph = CompressedSparseRowGraph | MutableGraph | AdjacencyMatrixGraph

/** The signature every factory in `__GRAPH_LAYOUTS` shares. */
export type GraphFactory = (options: GraphOptions) => Graph
