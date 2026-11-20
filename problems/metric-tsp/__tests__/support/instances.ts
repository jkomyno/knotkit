import type { GraphKind } from '@knotkit/graph'
import {
  type DistanceKind,
  type MetricTspInstance,
  type MetricTspPoint,
  METRIC_TSP_GRAPH_PRESETS,
  metricTspInstance,
} from 'src'

export function buildInstance(
  points: readonly MetricTspPoint[],
  distanceKind: DistanceKind = 'euclidean',
  layout: GraphKind = 'compressed-sparse-row',
): MetricTspInstance {
  return metricTspInstance({ name: 'test', distanceKind, points, graph: METRIC_TSP_GRAPH_PRESETS[layout] })
}

export const SQUARE: readonly MetricTspPoint[] = Object.freeze([
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
])

export const LINE: readonly MetricTspPoint[] = Object.freeze([
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 50, y: 0 },
  { x: 60, y: 0 },
  { x: 100, y: 0 },
])
