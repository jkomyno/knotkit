import { KeyEncodingInvalidInputError, KeyEncodingParseError } from '../errors'

interface TextEncoderLike {
  readonly encode: (value: string) => Uint8Array
}

interface TextDecoderLike {
  readonly decode: (value: Uint8Array) => string
}

// The source configuration targets ES2024 without DOM types, so the WHATWG
// codecs are reached through a narrow structural view of `globalThis`.
const constructors = globalThis as unknown as {
  readonly TextEncoder: new () => TextEncoderLike
  readonly TextDecoder: new (
    label: string,
    options: { readonly fatal: boolean; readonly ignoreBOM: boolean },
  ) => TextDecoderLike
}

const encoder: TextEncoderLike = new constructors.TextEncoder()

// `ignoreBOM: true` keeps a leading U+FEFF as text. The default strips it,
// which would decode two distinct encodings to one string.
const decoder: TextDecoderLike = new constructors.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
})

/** UTF-8 bytes of `value`, refusing an unpaired surrogate that `TextEncoder` would replace with U+FFFD. */
export function encodeUtf8Strict(value: unknown): Uint8Array {
  if (typeof value !== 'string') {
    throw new KeyEncodingInvalidInputError('INVALID_KEY_VALUE', 'String key must be a string')
  }

  const index = unpairedSurrogateIndex(value)

  if (index !== -1) {
    throw new KeyEncodingInvalidInputError(
      'INVALID_KEY_VALUE',
      `String key has an unpaired UTF-16 surrogate at index ${index}, which has no UTF-8 encoding`,
    )
  }

  return encoder.encode(value)
}

/** The string `bytes` encode, refusing malformed, overlong, or surrogate UTF-8. */
export function decodeUtf8Strict(bytes: Uint8Array): string {
  try {
    return decoder.decode(bytes)
  } catch {
    throw new KeyEncodingParseError('INVALID_UTF8', 'String key payload is not well-formed UTF-8')
  }
}

function unpairedSurrogateIndex(value: string): number {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)

      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return index
      }

      index += 1
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return index
    }
  }

  return -1
}
