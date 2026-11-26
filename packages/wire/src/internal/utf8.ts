import { WireInvalidInputError } from '../errors'

interface TextEncoderLike {
  readonly encode: (value: string) => Uint8Array
}

interface TextDecoderLike {
  readonly decode: (value: Uint8Array) => string
}

const constructors = globalThis as unknown as {
  readonly TextEncoder: new () => TextEncoderLike
  readonly TextDecoder: new (label: string, options: { readonly fatal: boolean }) => TextDecoderLike
}

const encoder: TextEncoderLike = new constructors.TextEncoder()
const decoder: TextDecoderLike = new constructors.TextDecoder('utf-8', { fatal: true })

export function encodeUtf8Strict(value: string): Uint8Array {
  if (hasUnpairedSurrogate(value)) {
    throw new WireInvalidInputError('INVALID_STRING', 'String contains an unpaired surrogate')
  }

  return encoder.encode(value)
}

export function decodeUtf8Strict(value: Uint8Array): string {
  try {
    return decoder.decode(value)
  } catch {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Bytes contain malformed UTF-8')
  }
}

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)

      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return true
      }

      index += 1
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true
    }
  }

  return false
}
