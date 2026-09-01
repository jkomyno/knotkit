import type { KnotkitError } from '@knotkit/errors'

import type { WireSection } from './envelope'
import type { WireFailureReason } from './failure-reasons'

/** A package-owned mapping from wire validation reasons to parse errors. */
export type WireFailureFactories<Error extends KnotkitError> = Readonly<
  Record<WireFailureReason, (detail: string) => Error>
>

/**
 * Throw the package error selected for a shared wire-validation reason.
 *
 * @throws {KnotkitError} The package-owned error selected by `reason`.
 */
export function failWire<Error extends KnotkitError>(
  factories: WireFailureFactories<Error>,
  reason: WireFailureReason,
  detail: string,
): never {
  throw factories[reason](detail)
}

/**
 * Reject buffers whose byte length could change while being decoded.
 *
 * @throws {KnotkitError} The package-owned `unstable-buffer` error.
 */
export function assertStableBuffer<Error extends KnotkitError>(
  bytes: Uint8Array,
  factories: WireFailureFactories<Error>,
): void {
  const buffer = bytes.buffer as ArrayBuffer & { readonly resizable?: boolean }
  if (!(buffer instanceof ArrayBuffer) || buffer.resizable === true) {
    failWire(factories, 'unstable-buffer', 'Binary input must be backed by a fixed-length ArrayBuffer')
  }
}

/**
 * Enforce a caller-declared decode-work budget before allocating output.
 *
 * @throws {KnotkitError} The package-owned `decode-budget-exceeded` error.
 */
export function assertDecodeBudget<Error extends KnotkitError>(
  count: number,
  maximum: number,
  factories: WireFailureFactories<Error>,
): void {
  if (!Number.isSafeInteger(count) || count < 0 || count > maximum) {
    failWire(factories, 'decode-budget-exceeded', `Decoded count ${count} exceeds the budget ${maximum}`)
  }
}

/**
 * Return the only section carrying `tag`, or fail with package-owned geometry.
 *
 * @throws {KnotkitError} The package-owned `invalid-section-geometry` error.
 */
export function requireSection<Error extends KnotkitError>(
  sections: readonly WireSection[],
  tag: number,
  factories: WireFailureFactories<Error>,
  detail: string,
): Uint8Array {
  let match: Uint8Array | undefined
  for (const section of sections) {
    if (section.tag !== tag) continue
    if (match !== undefined) failWire(factories, 'invalid-section-geometry', detail)
    match = section.bytes
  }
  if (match === undefined) failWire(factories, 'invalid-section-geometry', detail)
  return match
}
