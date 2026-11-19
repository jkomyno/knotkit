export {
  SLIDING_WINDOW_MEDIAN_ERROR_CODES,
  SLIDING_WINDOW_MEDIAN_INVALID_INPUT_ERROR_CODES,
  SlidingWindowMedianInvalidInputError,
  type SlidingWindowMedianErrorCode,
} from './errors'
export { type MedianScan, orderedMapMedians, sortWindowMedians, sortedArrayMedians } from './sliding-window-median'

export type { PositionMapFactory } from './injection'
export { FREQUENCY_TABLE_KINDS, FREQUENCY_TABLE_PRESETS, ORDERED_MAP_KINDS, POSITION_MAP_PRESETS } from './injectables'
export { WindowWidth } from './window-width'
