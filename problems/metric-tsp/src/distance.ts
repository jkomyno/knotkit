import { euclideanDistance as vectorDistance, uncheckedSquaredEuclideanDistance2D } from 'knotkit/distance'

/**
 * One point of a TSPLIB instance.
 *
 * The pair is `(x, y)` for `EUC_2D` and `(latitude, longitude)` in degrees and
 * decimal minutes for `GEO`, which is how TSPLIB stores both without a second
 * record shape.
 */
export interface MetricTspPoint {
  readonly x: number
  readonly y: number
}

/**
 * A TSPLIB edge-weight rule: the integer distance between two points.
 *
 * Both rules round to an integer, and an instance rejects any distance past
 * `floor(Number.MAX_SAFE_INTEGER / vertexCount)`, so a tour length stays exact
 * in `float64` arithmetic and equal tours need no tolerance to compare.
 */
export type DistanceRule = (from: MetricTspPoint, to: MetricTspPoint) => number

/** TSPLIB's `PI` constant, carried to the six digits its reference code uses. */
const TSPLIB_PI = 3.141592

/** TSPLIB's earth radius in kilometres. */
const EARTH_RADIUS_KILOMETERS = 6378.388

/**
 * Convert TSPLIB's degrees-and-decimal-minutes value to radians.
 *
 * TSPLIB writes `51.24` for 51° 24′, not for 51.24 decimal degrees, so the
 * fraction is scaled by 5/3 before the whole value is converted.
 */
function toRadians(value: number): number {
  const degrees = Math.trunc(value)
  const minutes = value - degrees

  return (TSPLIB_PI * (degrees + (5 * minutes) / 3)) / 180
}

/**
 * The TSPLIB `EUC_2D` distance: the Euclidean distance rounded to the nearest
 * integer.
 *
 * `Math.round` matches TSPLIB's `nint` on the non-negative distances this rule
 * produces. Coordinates may be negative; their distance may not.
 *
 * The square root of the summed squares is TSPLIB's own expression, so it
 * decides every distance whose square fits a double. When the square
 * overflows, `Math.hypot` answers instead, so a representable distance such as
 * `1e155` is never reported as `Infinity`.
 */
export function euclideanDistance(from: MetricTspPoint, to: MetricTspPoint): number {
  const { x: firstX, y: firstY } = from
  const { x: secondX, y: secondY } = to
  const squared = uncheckedSquaredEuclideanDistance2D(firstX, firstY, secondX, secondY)
  const distance =
    squared === Number.POSITIVE_INFINITY ? vectorDistance([firstX, firstY], [secondX, secondY]) : Math.sqrt(squared)
  return Math.round(distance)
}

/**
 * The TSPLIB `GEO` distance: the great-circle distance in kilometres, truncated
 * to an integer.
 *
 * TSPLIB truncates rather than rounds, which is why this rule reports a
 * distance one lower than `euclideanDistance` would on the same fraction. The
 * `acos` argument is clamped because floating-point rounding can push the
 * product of two unit cosines a hair past `1` for coincident points, where
 * `acos` would answer `NaN`.
 */
export function geographicDistance(from: MetricTspPoint, to: MetricTspPoint): number {
  const latitudeFrom = toRadians(from.x)
  const longitudeFrom = toRadians(from.y)
  const latitudeTo = toRadians(to.x)
  const longitudeTo = toRadians(to.y)

  const q1 = Math.cos(longitudeFrom - longitudeTo)
  const q2 = Math.cos(latitudeFrom - latitudeTo)
  const q3 = Math.cos(latitudeFrom + latitudeTo)

  const cosine = Math.max(-1, Math.min(1, 0.5 * ((1 + q1) * q2 - (1 - q1) * q3)))

  return Math.trunc(EARTH_RADIUS_KILOMETERS * Math.acos(cosine) + 1)
}

/**
 * The edge-weight rules this package implements, in the order the README and
 * the parser prefer them.
 *
 * The values name the mathematics; the TSPLIB headers they decode are
 * `EUC_2D` and `GEO`.
 */
export const DISTANCE_KINDS: readonly ['euclidean', 'geographic'] = Object.freeze(['euclidean', 'geographic'])

/** The edge-weight rule a {@link MetricTspInstance} reports. */
export type DistanceKind = (typeof DISTANCE_KINDS)[number]

/**
 * Every edge-weight rule, keyed by the `distanceKind` it implements and in
 * `DISTANCE_KINDS` order, so a caller, a test, or a benchmark can sweep the
 * closed set without naming a rule.
 */
export const DISTANCE_RULES: Readonly<Record<DistanceKind, DistanceRule>> = Object.freeze({
  euclidean: euclideanDistance,
  geographic: geographicDistance,
})
