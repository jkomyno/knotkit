import type { MetricTspInstance } from '../instance'
import { assertVertexCount } from './validation'

/**
 * The dense distance table of every instance {@link metricTspInstance} built,
 * keyed by the instance it belongs to.
 *
 * The table never leaves this package: a caller reads distances through
 * `instance.distance`, so no public view can write the values a solver reads.
 * A weak map keeps the table alive exactly as long as its instance.
 */
const TABLES = new WeakMap<MetricTspInstance, Float64Array>()

/** Record the table an instance was built with. Called once, by the factory. */
export function registerDistanceTable(instance: MetricTspInstance, table: Float64Array): void {
  TABLES.set(instance, table)
}

/**
 * The row-major `vertexCount²` distance table a solver indexes.
 *
 * An instance from {@link metricTspInstance} answers with its own table in
 * `O(1)`. Any other object that satisfies the interface, such as a spread copy,
 * is read once through its `distance` member into a fresh table, so the
 * solvers accept the whole structural type rather than one constructor's
 * output.
 *
 * @throws {MetricTspInvalidInputError} With code `INVALID_VERTEX_COUNT` or
 * `MAX_CAPACITY_EXCEEDED` when a foreign instance reports a vertex count no
 * instance could have.
 */
export function distanceTable(instance: MetricTspInstance): Float64Array {
  const table = TABLES.get(instance)

  if (table !== undefined) {
    return table
  }

  const vertexCount = instance.vertexCount

  assertVertexCount(vertexCount)

  const copy = new Float64Array(vertexCount * vertexCount)

  for (let from = 0; from < vertexCount; from += 1) {
    for (let to = 0; to < vertexCount; to += 1) {
      copy[from * vertexCount + to] = instance.distance(from, to)
    }
  }

  return copy
}
