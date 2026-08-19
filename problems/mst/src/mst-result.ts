/**
 * The outcome of one minimum-spanning-tree run.
 *
 * The tree is returned as a rooted parent array rather than an edge list:
 * `parents[v]` is the vertex `v` hangs from, and the single root holds `-1`.
 * That is the same information as `n - 1` edges in half the storage, and it
 * makes the structural invariants — exactly one root, no cycles, every vertex
 * reachable — checkable without a separate edge container. Recover the edge
 * multiset by walking `v` from `0` to `vertexCount - 1` and taking every
 * `(parents[v], v)` pair where `parents[v] !== -1`.
 *
 * `weight` is the exact signed sum of the chosen edges, accumulated in
 * integer arithmetic against `Int32Array` weights.
 *
 * Every solver in this package returns this shape, so Prim and Kruskal are
 * directly comparable. Note that edges may legitimately differ between
 * variants when weights tie: the *weight* is determined, a particular
 * minimum spanning tree is not.
 */
export interface MstResult {
  /** Total weight of the spanning tree. Signed; the datasets contain negative weights. */
  readonly weight: number
  /** Parent of each vertex in the rooted tree, length `vertexCount`, with `-1` at the root. */
  readonly parents: Int32Array
}

/** The parent value marking the root of the tree. */
export const NO_PARENT = -1
