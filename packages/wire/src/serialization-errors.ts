import { type KnotkitError, isInvalidInputError } from '@knotkit/errors'

import { type WireInvalidInputErrorCode } from './errors'

/**
 * A package's translation from wire's caller-contract codes to its own closed
 * invalid-input codes.
 *
 * Declaring this record is what keeps the translation exhaustive: `Code` is the
 * package's own union, so deleting a code from the package's closed list fails
 * to typecheck here, and adding a code to `WireInvalidInputErrorCode` fails to
 * typecheck in every package until it says what the new failure means.
 */
export type WireSerializationCodeMap<Code extends string> = Readonly<Record<WireInvalidInputErrorCode, Code>>

/**
 * Run one write, translating every `@knotkit/wire` caller-contract failure into
 * the package's own error and code.
 *
 * Wire rejects a caller contract for four reasons a structure package must
 * restate in its own closed list: an argument out of range (`INVALID_ARGUMENT`),
 * an unpaired surrogate with no strict UTF-8 encoding (`INVALID_STRING`), a
 * codec returning malformed bytes (`INVALID_CODEC_RESULT`), and a codec mapping
 * two distinct values to identical bytes (`NON_INJECTIVE_CODEC`). Without this
 * mapping, a caller catching the package's `InvalidInputError` would see a bare
 * `WireInvalidInputError` escape instead, which breaks the package's promise
 * that every throw carries a code from its own list.
 *
 * @param codes - The package's translation of each wire code.
 * @param makeError - Builds the package's error from a translated code.
 * @param detail - The operation named in the message, such as `heap artifact`.
 * @param write - The write to run.
 *
 * @throws {KnotkitError} The package error selected by `codes` for a wire
 * caller-contract failure; any other error is rethrown untouched.
 */
export function mapWireSerializationError<Code extends string, T>(
  codes: WireSerializationCodeMap<Code>,
  makeError: (code: Code, detail: string) => KnotkitError,
  detail: string,
  write: () => T,
): T {
  try {
    return write()
  } catch (error) {
    // Structural rather than `instanceof`: a wire error from another copy of the
    // package, or from another realm, still carries the fields this translation
    // reads, which is exactly the rule AGENTS.md gives callers.
    if (!isInvalidInputError(error) || error.packageName !== '@knotkit/wire' || !Object.hasOwn(codes, error.code)) {
      throw error
    }

    throw makeError(codes[error.code as WireInvalidInputErrorCode], `Binary ${detail}: ${error.message}`)
  }
}
