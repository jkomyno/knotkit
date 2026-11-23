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

/**
 * The only module in this package that names a concrete knotkit structure.
 *
 * Every preset is a {@link ClientDeciderFactory}, so a replay never learns which
 * structure it drives, and a kind Knotkit adds later is enrolled by adding its row
 * to {@link CLIENT_DECIDER_PRESETS}.
 */

/**
 * What a keyed table does with a client it has no room for: refuse it.
 *
 * This workload's server holds its memory bound, so a client the table cannot
 * track is turned away rather than admitted untracked. The other choice would make
 * the key bound invisible to the measurement: an untracked allowance admits weight
 * no meter recorded, which the trailing-window bound cannot account for.
 */
export const TABLE_FULL_CHOICE: KeyedTableFullChoice = 'refuse'

/** The decision as one of this problem's outcomes, folding a table's tracked and untracked allowances apart. */
function outcomeOf(decision: KeyedTableDecision): DecisionOutcome {
  if (decision.outcome === 'allowed') {
    return decision.untracked ? 'untracked' : 'allowed'
  }

  return decision.outcome
}

/**
 * One meter of `kind`, over this problem's shared parameters and the clock the
 * table hands it.
 *
 * `__RATE_LIMITER_LAYOUTS` is the sweep table, and enrolling a kind through it is
 * what makes a kind added to `RATE_LIMITER_KINDS` reach this benchmark without an
 * edit here. `RateLimiterParametersByKind` relates each kind to its own options
 * row, and the token bucket is the one row carrying a refill amount, so that kind
 * is the one branch that reads it.
 */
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

    return Object.freeze({
      kind,
      get size(): number {
        return table.size
      },
      take: (key: string, weight: number): DecisionOutcome => outcomeOf(table.take(key, weight)),
    })
  }
}

/**
 * Every preset this problem replays a trace through, keyed by the label that
 * identifies it in test names and benchmark rows.
 *
 * The keys are `ClientDeciderKind` exactly, so a benchmark row and the `kind` a
 * decider reports read the same, and a rate-limit kind added to `RATE_LIMITER_KINDS`
 * fails to typecheck here until its row is enrolled. The suite, the benchmark, and
 * the memory measurement all iterate this table rather than each keeping its own
 * list. The baseline is last, so it reads as the reference beside the held
 * structures.
 */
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
