import { __BITSET_LAYOUTS } from 'knotkit/bitset'
import { __DEQUE_LAYOUTS } from 'knotkit/deque'
import { __GRAPH_LAYOUTS } from 'knotkit/graph'
import type { LivenessStorage } from './injection'

export const LIVENESS_STORAGE: LivenessStorage = Object.freeze({
  graph: __GRAPH_LAYOUTS['compressed-sparse-row'],
  bitset: __BITSET_LAYOUTS.dense,
  deque: __DEQUE_LAYOUTS['float64-array'],
})
