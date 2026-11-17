/**
 * The largest dense `n × n` distance table this package allocates, in bytes:
 * `2 ** 28` (256 MiB).
 *
 * It matches `@knotkit/graph`'s `GRAPH_MAX_MATRIX_BYTES`, because an instance
 * holds the distance table and, in the `adjacency-matrix` layout, a weighted
 * graph of the same shape.
 */
export const METRIC_TSP_MAX_DISTANCE_BYTES: number = 2 ** 28

/**
 * The largest instance this package accepts: the vertex count whose dense
 * distance table exactly fits {@link METRIC_TSP_MAX_DISTANCE_BYTES}.
 *
 * The bound is the allocation rather than a round number, because the table is
 * what an instance costs and what every solver reads. `Math.floor` rounds down
 * from 5792.6.
 */
export const METRIC_TSP_MAX_VERTEX_COUNT: number = Math.floor(
  Math.sqrt(METRIC_TSP_MAX_DISTANCE_BYTES / Float64Array.BYTES_PER_ELEMENT),
)

/**
 * The largest vertex count {@link heldKarp} accepts.
 *
 * The exact solver keeps `2^(n - 1) × (n - 1)` distances in one `Float64Array`.
 * At `n = 18` that is 18 MB, which is the last size that stays a small
 * allocation; at `n = 22` it would be 352 MB and take minutes.
 */
export const HELD_KARP_MAX_VERTEX_COUNT: number = 18
