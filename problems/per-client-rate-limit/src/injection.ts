import type { Clock } from 'knotkit/cache'
import type { RateLimiterKind } from 'knotkit/rate-limit'
import type { PresetParameters } from './preset-parameters'

/** Every outcome a preset can report for one arrival, a meter's three and a table's two more. */
export const DECISION_OUTCOMES: readonly ['allowed', 'untracked', 'denied', 'never-fits', 'refused'] = Object.freeze([
  'allowed',
  'untracked',
  'denied',
  'never-fits',
  'refused',
] as const)

/** One of the outcomes {@link DECISION_OUTCOMES} names. */
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number]

/** One arrival of a per-client trace: the instant it lands on, the client, and the weight it spends. */
export interface TraceArrival {
  /** Whole-millisecond instant on the trace's own scale, nondecreasing along the trace. */
  readonly at: number
  /** The client this arrival belongs to. A key the preset has not seen is a new client. */
  readonly key: string
  /** The weight this arrival spends, a positive integer no larger than the preset's capacity. */
  readonly weight: number
}

/**
 * Every preset this problem replays a trace through: one per rate-limit kind a
 * keyed table can hold, and the hand-written `Map` counter as the baseline.
 */
export type ClientDeciderKind = RateLimiterKind | 'map-fixed-window'

/**
 * One preset's answer to a trace: one decision per arrival, and the clients it
 * holds state for.
 *
 * A keyed table and the baseline both meet this contract, so a replay never
 * learns which one it drives. Every callable member is declared in property
 * syntax, so `strictFunctionTypes` keeps the parameters contravariant.
 */
export interface ClientDecider {
  /** The preset answering: a rate-limit kind, or `'map-fixed-window'` for the baseline. */
  readonly kind: ClientDeciderKind
  /** How many clients this preset holds state for, after every arrival it has answered. O(1). */
  readonly size: number
  /** Spend `weight` against `key` and report the outcome. */
  readonly take: (key: string, weight: number) => DecisionOutcome
}

/**
 * Build one preset over the clock a replay moves.
 *
 * The clock is injected rather than read, so a replay decides every arrival at
 * the instant the trace states and a rerun decides the same way.
 */
export type ClientDeciderFactory = (parameters: PresetParameters, clock: Clock) => ClientDecider

/** The clock a replay moves: the source every meter of one preset reads, and the drive to each arrival. */
export interface ReplayClock {
  /** The time source handed to the preset. */
  readonly clock: Clock
  /** Replace the reading outright, so the next decision lands on `reading`. */
  readonly set: (reading: number) => void
}
