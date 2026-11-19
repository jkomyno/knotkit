import type { OrderedMap } from '@knotkit/ordered-map'

/** Create a fresh map from input positions to their numeric values for a single scan. */
export type PositionMapFactory = (
  order: (a: number, b: number) => number,
) => Pick<OrderedMap<number, number>, 'at' | 'set' | 'delete'>
