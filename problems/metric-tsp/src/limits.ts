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
 * The bound covers the distance table, not the whole instance. Construction
 * also allocates the complete edge list as three typed-array columns, 16 bytes
 * per edge, before the injected factory allocates anything of its own: at the
 * cap that is 256 MiB of table plus 256 MiB of columns, and the
 * `adjacency-matrix` layout adds its own 256 MiB. A caller sizing a worker or a
 * browser tab should budget about 512 MiB for the packed-rows and adjacency-list
 * layouts and about 768 MiB for the matrix at the maximum vertex count.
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
