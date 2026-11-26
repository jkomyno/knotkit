import type { KnotkitError } from 'knotkit/errors'

import type { WireSection } from './envelope'
import {
  WIRE_FAILURE_CODES,
  WIRE_FAILURE_REASONS,
  type WireFailureCode,
  type WireFailureReason,
} from './failure-reasons'

/** A package-owned mapping from wire validation reasons to parse errors. */
export type WireFailureFactories<E extends KnotkitError> = Readonly<Record<WireFailureReason, (detail: string) => E>>

/**
 * Throw the package error selected for a shared wire-validation reason.
 *
 * @throws {KnotkitError} The package-owned error selected by `reason`.
 */
export function failWire<E extends KnotkitError>(
  factories: WireFailureFactories<E>,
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
export function assertStableBuffer<E extends KnotkitError>(
  bytes: Uint8Array,
  factories: WireFailureFactories<E>,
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
export function assertDecodeBudget<E extends KnotkitError>(
  count: number,
  maximum: number,
  factories: WireFailureFactories<E>,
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
export function requireSection<E extends KnotkitError>(
  sections: readonly WireSection[],
  tag: number,
  factories: WireFailureFactories<E>,
  detail: string,
): Uint8Array {
  let match: Uint8Array | undefined

  for (const section of sections) {
    if (section.tag !== tag) {
      continue
    }

    if (match !== undefined) {
      failWire(factories, 'invalid-section-geometry', detail)
    }

    match = section.bytes
  }

  if (match === undefined) {
    failWire(factories, 'invalid-section-geometry', detail)
  }

  return match
}

/**
 * Build one package parse-error factory per wire failure reason.
 *
 * `create` receives the code a consumer package owns for each reason, so the
 * package error constructor type-checks that its closed code list covers every
 * member of {@link WIRE_FAILURE_REASONS}.
 */
export function wireFailureFactories<E extends KnotkitError>(
  create: (code: WireFailureCode, detail: string) => E,
): WireFailureFactories<E> {
  const factories = Object.fromEntries(
    WIRE_FAILURE_REASONS.map((reason) => [reason, (detail: string) => create(WIRE_FAILURE_CODES[reason], detail)]),
  ) as Record<WireFailureReason, (detail: string) => E>

  return Object.freeze(factories)
}

/**
 * Reject an artifact carrying a section its layout forbids.
 *
 * @throws {KnotkitError} The package-owned `invalid-section-geometry` error.
 */
export function rejectSection<E extends KnotkitError>(
  sections: readonly WireSection[],
  tag: number,
  factories: WireFailureFactories<E>,
  detail: string,
): void {
  for (const section of sections) {
    if (section.tag === tag) {
      failWire(factories, 'invalid-section-geometry', detail)
    }
  }
}
