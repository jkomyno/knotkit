import { GRAPH_MAX_MATRIX_BYTES } from '@knotkit/graph'

/**
 * The largest dense `n × n` distance table this package allocates, in bytes,
 * which is also the largest weighted matrix `@knotkit/graph` will build.
 *
 * Read from graph's own export rather than restating the number, so the two
 * bounds cannot drift: an instance's `adjacency-matrix` view is exactly a
 * weighted matrix of this size.
 */
export const METRIC_TSP_MAX_DISTANCE_BYTES: number = GRAPH_MAX_MATRIX_BYTES

/**
 * The largest vertex count whose dense distance table fits
 * {@link METRIC_TSP_MAX_DISTANCE_BYTES}: 5,792, since `Math.floor` rounds down
 * from 5792.6.
 *
 * The bound covers the distance table, not the whole instance. At the cap, with
 * `m = n (n - 1) / 2` = 16,770,736 edges, a built instance retains:
 *
 * - the distance table, `8 n²` bytes: 256 MiB;
 * - its graph, which stores each edge in both directions. `compressed-sparse-row`
 *   holds `4 (n + 1) + 12 · 2m` bytes, about 384 MiB. `adjacency-list` holds at
 *   least the same 12 bytes per stored arc, plus per-row bookkeeping and any
 *   spare row capacity. `adjacency-matrix` holds `8 n²` bytes: 256 MiB.
 *
 * Construction peaks above that. This package passes the edge list as three
 * typed-array columns, `16 m` bytes or 256 MiB, and the injected factory
 * validates and copies those columns before it builds its rows. That peak has
 * not been measured, so size a worker or a browser tab from a measured run on
 * the target runtime rather than from these figures.
 */
export const METRIC_TSP_MAX_VERTEX_COUNT: number = Math.floor(
  Math.sqrt(METRIC_TSP_MAX_DISTANCE_BYTES / Float64Array.BYTES_PER_ELEMENT),
)

/**
 * The largest vertex count {@link heldKarp} accepts.
 *
 * The exact solver keeps `2^(n - 1) × (n - 1)` distances in one `Float64Array`.
 * At `n = 18` that is 18 MB, which is the last size that stays a small
 * allocation; at `n = 22` it would be 352 MB and the allocation, not the
 * arithmetic, would dominate a call.
 */
export const HELD_KARP_MAX_VERTEX_COUNT: number = 18
