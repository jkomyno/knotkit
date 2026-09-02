interface TextDecoderLike {
  readonly decode: (value: Uint8Array) => string
}

const constructors = globalThis as unknown as {
  readonly TextDecoder: new (label: string) => TextDecoderLike
}

const latin1: TextDecoderLike = new constructors.TextDecoder('latin1')

/**
 * Map a byte run to a one-to-one string key.
 *
 * Every byte decodes to its own code point under `latin1`, so two runs share a
 * key exactly when they are byte-equal. One native decode per element is
 * cheaper than building a hexadecimal key in JavaScript.
 */
export function byteKey(bytes: Uint8Array): string {
  return latin1.decode(bytes)
}
