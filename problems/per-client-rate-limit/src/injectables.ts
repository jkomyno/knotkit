import type { Clock } from 'knotkit/cache'
import {
  __RATE_LIMITER_LAYOUTS,
  RATE_LIMITER_KINDS,
  type KeyedRateLimitTable,
  type KeyedTableDecision,
  type KeyedTableFullChoice,
  type RateLimiterKind,
  type RateLimiterOptions,
  type RateLimiterParametersByKind,
  type RateMeter,
  keyedRateLimitTable,
} from 'knotkit/rate-limit'
import { mapFixedWindowDecider } from './baseline'
import type { ClientDecider, ClientDeciderFactory, ClientDeciderKind, DecisionOutcome } from './injection'
import type { PresetParameters } from './preset-parameters'

/** What a keyed table does with a client it has no room for: refuse it. */
export const TABLE_FULL_CHOICE: KeyedTableFullChoice = 'refuse'

/** The decision as one of this problem's outcomes, folding a table's tracked and untracked allowances apart. */
function outcomeOf(decision: KeyedTableDecision): DecisionOutcome {
  if (decision.outcome === 'allowed') {
    return decision.untracked ? 'untracked' : 'allowed'
  }

  return decision.outcome
}

/** One meter of `kind`, over this problem's shared parameters and the clock the table hands it. */
function presetMeter(kind: RateLimiterKind, parameters: PresetParameters): (clock: Clock) => RateMeter {
  if (kind === 'token-bucket') {
    return (clock: Clock): RateMeter => {
      const row: RateLimiterParametersByKind['token-bucket'] = {
        capacity: parameters.capacity,
        windowDuration: parameters.windowDuration,
        refillAmount: parameters.refillAmount,
        clock,
      }

      return __RATE_LIMITER_LAYOUTS['token-bucket'](row)
    }
  }

  return (clock: Clock): RateMeter => {
    const row: RateLimiterOptions = {
      capacity: parameters.capacity,
      windowDuration: parameters.windowDuration,
      clock,
    }

    return __RATE_LIMITER_LAYOUTS[kind](row)
  }
}

/** A bounded keyed table of one kind's meters, replayed as one decider. */
function tableDecider(kind: RateLimiterKind): ClientDeciderFactory {
  return (parameters: PresetParameters, clock: Clock): ClientDecider => {
    const table: KeyedRateLimitTable<string> = keyedRateLimitTable<string>({
      maxKeyCount: parameters.maxKeyCount,
      whenFull: TABLE_FULL_CHOICE,
      clock,
      meter: presetMeter(kind, parameters),
    })

    return {
      kind,
      get size(): number {
        return table.size
      },
      take: (key: string, weight: number): DecisionOutcome => outcomeOf(table.take(key, weight)),
    }
  }
}

/** Every preset this problem replays a trace through, keyed by the `kind` its decider reports. */
export const CLIENT_DECIDER_PRESETS: Readonly<Record<ClientDeciderKind, ClientDeciderFactory>> = Object.freeze({
  'fixed-window': tableDecider('fixed-window'),
  'sliding-window-log': tableDecider('sliding-window-log'),
  'sliding-window-counter': tableDecider('sliding-window-counter'),
  'token-bucket': tableDecider('token-bucket'),
  'map-fixed-window': mapFixedWindowDecider,
})

/** Every preset in the order {@link CLIENT_DECIDER_PRESETS} declares them, for a sweep that names none. */
export const CLIENT_DECIDER_KINDS: readonly ClientDeciderKind[] = Object.freeze([
  ...RATE_LIMITER_KINDS,
  'map-fixed-window',
])
