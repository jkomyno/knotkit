import { KeyEncodingInvalidInputError, KeyEncodingParseError } from '../errors'

export function assertBytes(value: unknown, name: string): asserts value is Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new KeyEncodingInvalidInputError('INVALID_KEY_VALUE', `${name} must be a Uint8Array`)
  }
}

/** Validate `bytes` and `offset` for a decoder, returning the offset to read from. */
export function decodeStart(bytes: unknown, offset: unknown): number {
  assertBytes(bytes, 'Encoded key')

  if (offset === undefined) {
    return 0
  }

  if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > bytes.byteLength) {
    throw new KeyEncodingInvalidInputError(
      'INVALID_OFFSET',
      `Offset must be an integer from 0 through ${bytes.byteLength}, the encoded key's byte length`,
    )
  }

  return offset
}

/** Require `width` bytes at `offset`. */
export function assertAvailable(bytes: Uint8Array, offset: number, width: number): void {
  if (bytes.byteLength - offset < width) {
    throw new KeyEncodingParseError(
      'TRUNCATED_KEY',
      `Encoded key needs ${width} bytes at offset ${offset} but has ${bytes.byteLength - offset}`,
    )
  }
}

/**
 * Without an explicit offset a decoder reads `bytes` as exactly one key, so bytes left after it are an error rather
 * than silently ignored. With an offset the key is read in place and the rest belongs to the caller.
 */
export function assertConsumed(bytes: Uint8Array, offset: number | undefined, next: number): void {
  if (offset === undefined && next !== bytes.byteLength) {
    throw new KeyEncodingParseError(
      'TRAILING_BYTES',
      `Encoded key ends at offset ${next} but ${bytes.byteLength - next} more bytes follow; pass an offset to read one key from a longer buffer`,
    )
  }
}
