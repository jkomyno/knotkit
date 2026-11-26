interface WebPlatform {
  readonly TextEncoder: new () => { readonly encode: (value: string) => Uint8Array }
  readonly crypto: {
    readonly subtle: { readonly digest: (algorithm: 'SHA-256', data: Uint8Array) => Promise<ArrayBuffer> }
  }
}

const platform = globalThis as unknown as WebPlatform

/**
 * SHA-256 of a string's UTF-8 bytes or of a byte array, as lowercase hex. Uses Web Crypto, so it runs unchanged in
 * browsers, Node.js, and Bun. Takes linear time in the input length.
 */
export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new platform.TextEncoder().encode(value) : value
  const digest = new Uint8Array(await platform.crypto.subtle.digest('SHA-256', bytes))

  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
