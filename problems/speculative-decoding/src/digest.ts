export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : Uint8Array.from(value)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
