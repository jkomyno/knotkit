import type { DistributionSupport } from '../distribution'

export const REAL_SUPPORT: DistributionSupport = Object.freeze({ lowerBound: -Infinity, upperBound: Infinity })
export const NONNEGATIVE_SUPPORT: DistributionSupport = Object.freeze({ lowerBound: 0, upperBound: Infinity })
export const UNIT_INTERVAL_SUPPORT: DistributionSupport = Object.freeze({ lowerBound: 0, upperBound: 1 })
