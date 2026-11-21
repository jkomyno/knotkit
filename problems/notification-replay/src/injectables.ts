import { type FrequencyTable, __FREQUENCY_TABLE_LAYOUTS } from 'knotkit/frequency-table'
import type { FrequencyTableKind } from './injection'

export { FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS as FREQUENCY_TABLE_PRESETS } from 'knotkit/frequency-table'
export { invertedIndex as createSubscriptionIndex } from 'knotkit/inverted-index'

/** Each prepared source owns a fresh table from a built-in layout. */
export function createTopicCounts(topicCount: number, layout: FrequencyTableKind = 'flat'): FrequencyTable {
  return __FREQUENCY_TABLE_LAYOUTS[layout](topicCount)
}
