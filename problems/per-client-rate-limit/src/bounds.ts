import type { ClientDeciderKind } from './injection'
import type { PresetParameters } from './preset-parameters'

/**
 * The most weight each preset documents it admits in one trailing window of
 * `windowDuration` milliseconds, in this problem's parameters.
 *
 * Every number comes from the promise its kind states in
 * [the rate-limit README](../../packages/rate-limit/README.md#choose-an-implementation).
 * The baseline runs the fixed window's algorithm, so it shares that bound.
 */
export function trailingWindowBounds(parameters: PresetParameters): Readonly<Record<ClientDeciderKind, number>> {
  const { capacity, refillAmount } = parameters

  return {
    'fixed-window': 2 * capacity,
    'sliding-window-log': capacity,
    'sliding-window-counter': 2 * capacity,
    'token-bucket': capacity + refillAmount,
    'map-fixed-window': 2 * capacity,
  }
}
