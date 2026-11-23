import type { AllowedDecision, NeverFitsDecision } from '../rate-limit'

export const ALLOWED: AllowedDecision = Object.freeze({ outcome: 'allowed' })

export const NEVER_FITS: NeverFitsDecision = Object.freeze({ outcome: 'never-fits' })

/** The window index a meter holds before its first reading, below every index a finite reading names. */
export const BEFORE_EVERY_WINDOW: number = Number.NEGATIVE_INFINITY
