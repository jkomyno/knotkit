import type { ClientDeciderKind } from './injection'
import type { PresetParameters } from './preset-parameters'

/**
 * The most weight each preset documents it admits in one trailing window of
 * `windowDuration` milliseconds, in this problem's parameters.
 *
 * Every number comes from the promise its kind states in
 * [the rate-limit README](../../packages/rate-limit/README.md#choose-an-implementation):
 * the sliding-window log admits exactly the capacity, the fixed window up to twice
 * it across a boundary, the sliding-window counter approaches twice it without
 * exceeding it, and the token bucket admits the capacity plus what refills over one
 * window. The baseline runs the fixed window's algorithm, so it inherits that
 * bound; the point of measuring it is what it costs in memory, not a different
 * decision.
 *
 * The record is keyed by every `ClientDeciderKind`, so a preset added to the table
 * fails to typecheck until its documented bound is stated here too.
 */
export function trailingWindowBounds(parameters: PresetParameters): Readonly<Record<ClientDeciderKind, number>> {
  const { capacity, refillAmount } = parameters

  return Object.freeze({
    'fixed-window': 2 * capacity,
    'sliding-window-log': capacity,
    'sliding-window-counter': 2 * capacity,
    'token-bucket': capacity + refillAmount,
    'map-fixed-window': 2 * capacity,
  })
}
