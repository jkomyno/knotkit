import { PerClientRateLimitInvalidInputError } from './errors'

declare const presetParametersBrand: unique symbol

/**
 * The numbers one replay reads, before construction checks them.
 */
export interface PresetParameterValues {
  /** The most weight one instant can admit from a fresh state, per client. */
  readonly capacity: number
  /** The width of the kind's trailing window, in milliseconds. */
  readonly windowDuration: number
  /** The weight a `token-bucket` preset regains over one `windowDuration`. */
  readonly refillAmount: number
  /** The most clients a keyed table holds meters for. */
  readonly maxKeyCount: number
}

/**
 * One replay's parameters, checked once at the input boundary.
 *
 * Both the keyed-table presets and the hand-written baseline read these values,
 * and only `knotkit/rate-limit` also receives them: it owns the bounds on its own
 * options record, so the check here is the one the baseline relies on and the
 * package repeats, not a second copy of the same rule.
 */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type PresetParameters = PresetParameterValues & { readonly [presetParametersBrand]: true }

/** The shared rule this problem's parameters keep: every one of them is a positive safe integer. */
function assertCount(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new PerClientRateLimitInvalidInputError(
      'INVALID_PARAMETERS',
      `${name} must be a positive safe integer, found ${String(value)}`,
    )
  }
}

/** @throws {PerClientRateLimitInvalidInputError} With `INVALID_PARAMETERS` for a value outside its bound. */
function make(values: PresetParameterValues): PresetParameters {
  assertCount('capacity', values.capacity)
  assertCount('windowDuration', values.windowDuration)
  assertCount('refillAmount', values.refillAmount)
  assertCount('maxKeyCount', values.maxKeyCount)
  return values as PresetParameters
}

export const PresetParameters: { readonly make: typeof make } = Object.freeze({ make })
