import type { KnotkitError } from '@knotkit/errors'

import type { WireFailureReason } from './failure-reasons'

/** A package-owned mapping from wire validation reasons to parse errors. */
export type WireFailureFactories<Error extends KnotkitError> = Readonly<
  Record<WireFailureReason, (detail: string) => Error>
>

/** Throw the package error selected for a shared wire-validation reason. */
export function failWire<Error extends KnotkitError>(
  factories: WireFailureFactories<Error>,
  reason: WireFailureReason,
  detail: string,
): never {
  throw factories[reason](detail)
}

/** Reject buffers whose byte length could change while being decoded. */
export function assertStableBuffer<Error extends KnotkitError>(
  bytes: Uint8Array,
  factories: WireFailureFactories<Error>,
): void {
  const buffer = bytes.buffer as ArrayBuffer & { readonly resizable?: boolean }
  if (!(buffer instanceof ArrayBuffer) || buffer.resizable === true) {
    failWire(factories, 'unstable-buffer', 'Binary input must be backed by a fixed-length ArrayBuffer')
  }
}

/** Enforce a caller-declared decode-work budget before allocating output. */
export function assertDecodeBudget<Error extends KnotkitError>(
  count: number,
  maximum: number,
  factories: WireFailureFactories<Error>,
): void {
  if (!Number.isSafeInteger(count) || count < 0 || count > maximum) {
    failWire(factories, 'decode-budget-exceeded', `Decoded count ${count} exceeds the budget ${maximum}`)
  }
}
