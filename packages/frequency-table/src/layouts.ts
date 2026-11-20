import { fenwickFrequencyTable } from './fenwick-frequency-table'
import { flatFrequencyTable } from './flat-frequency-table'
import type { FrequencyTableFactory, FrequencyTableKind } from './frequency-table'

/** Every layout, keyed by the kind its factory reports. */
export const __FREQUENCY_TABLE_LAYOUTS: Readonly<Record<FrequencyTableKind, FrequencyTableFactory>> = Object.freeze({
  fenwick: fenwickFrequencyTable,
  flat: flatFrequencyTable,
})
