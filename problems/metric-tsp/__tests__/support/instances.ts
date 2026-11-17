import type { GraphKind } from '@knotkit/graph'
import {
  type DistanceKind,
  type MetricTspInstance,
  type MetricTspPoint,
  METRIC_TSP_GRAPH_PRESETS,
  metricTspInstance,
} from 'src'

/**
 * Build a test instance in one layout, defaulting to `compressed-sparse-row`.
 *
 * Every solver test needs an instance and only the layout sweep cares which
 * one, so this keeps the default in one place.
 */
export function buildInstance(
  points: readonly MetricTspPoint[],
  distanceKind: DistanceKind = 'euclidean',
  layout: GraphKind = 'compressed-sparse-row',
): MetricTspInstance {
  return metricTspInstance({ name: 'test', distanceKind, points, graph: METRIC_TSP_GRAPH_PRESETS[layout] })
}

/** A 10-unit square: four sides of 10 and two diagonals of 14 after `EUC_2D` rounding. */
export const SQUARE: readonly MetricTspPoint[] = Object.freeze([
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
])

/** Five collinear cities, where closest and farthest insertion pick different vertices. */
export const LINE: readonly MetricTspPoint[] = Object.freeze([
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 50, y: 0 },
  { x: 60, y: 0 },
  { x: 100, y: 0 },
])
