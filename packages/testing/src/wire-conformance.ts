import {
  mapWireSerializationError,
  tamperEnvelope,
  WIRE_FAILURE_CODES,
  WIRE_FAILURE_REASONS,
  WIRE_TAMPER_REASONS,
  type WireFailureCode,
  type WireFailureReason,
  type WireTamperReason,
} from 'knotkit/wire'

import { artifactCodes } from './edit-artifact'
import { TestingInvalidInputError } from './errors'

/**
 * A wire failure reason no damage to the envelope can provoke, because raising it takes the module's own header
 * fields or codec.
 */
export type WireModuleFailureReason = Exclude<WireFailureReason, WireTamperReason | 'wrong-format'>

/** The call that provokes a module-owned failure, or `'unreachable'` when the module's decoder cannot raise it. */
export type WireConformanceProbe = (() => unknown) | 'unreachable'

/** What a module hands over to have every wire failure reason exercised against its decoder. */
export interface WireConformanceInput {
  /** A valid artifact the module's serializer wrote. */
  readonly sample: Uint8Array
  /** The module's decoder, closed over whatever codec or order `sample` needs. */
  readonly deserialize: (value: unknown) => unknown
  /**
   * One entry per module-owned reason. The record is total on purpose: a reason added to `knotkit/wire` fails to
   * typecheck here until the module says how its decoder raises it, or that it cannot.
   */
  readonly probes: Readonly<Record<WireModuleFailureReason, WireConformanceProbe>>
}

/** One row of the conformance sweep: the parse code the module owns for a reason, and the call that must raise it. */
export type WireConformanceRow = readonly [code: WireFailureCode, probe: () => unknown]

/**
 * Derive one probe per wire failure reason for a module's binary decoder, in `WIRE_FAILURE_REASONS` order.
 *
 * The envelope's own failures come from `tamperEnvelope`, so no suite reads the envelope's byte layout to provoke
 * them; `wrong-format` hands the decoder the sample's bytes as a plain number array. Rows for `'unreachable'`
 * reasons are left out, and so is `unstable-buffer` where the runtime exposes no `SharedArrayBuffer` to provoke it.
 *
 * @example
 * ```ts
 * import { captureError, wireConformanceRows } from 'knotkit/testing'
 *
 * it.each(wireConformanceRows({ sample, deserialize, probes }))('raises %s', (code, probe) => {
 *   expect(captureError(probe)).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/heap', code })
 * })
 * ```
 *
 * @throws {TestingInvalidInputError} With `INVALID_ARTIFACT` when `sample` is not a valid envelope, or has no
 * section to damage.
 */
export function wireConformanceRows(input: WireConformanceInput): readonly WireConformanceRow[] {
  const { sample, deserialize, probes } = input
  const rows: WireConformanceRow[] = []

  for (const reason of WIRE_FAILURE_REASONS) {
    const code = WIRE_FAILURE_CODES[reason]

    if (reason === 'unstable-buffer' && typeof SharedArrayBuffer === 'undefined') {
      continue
    }

    if (isTamperReason(reason)) {
      const tampered = mapWireSerializationError(
        artifactCodes,
        (errorCode, detail) => new TestingInvalidInputError(errorCode, detail),
        'conformance sample',
        () => tamperEnvelope(sample, reason),
      )

      rows.push([code, () => deserialize(tampered)])
    } else if (reason === 'wrong-format') {
      rows.push([code, () => deserialize(Array.from(sample))])
    } else {
      const probe = probes[reason]

      if (probe !== 'unreachable') {
        rows.push([code, probe])
      }
    }
  }

  return rows
}

function isTamperReason(reason: WireFailureReason): reason is WireTamperReason {
  return (WIRE_TAMPER_REASONS as readonly WireFailureReason[]).includes(reason)
}
