import { describe, expect, it } from 'bun:test'
import { HASH_IDENTITY_VERSION, HashParseError, hashFromIdentity, xxh64 } from '../../src'
import { deserializeHashIdentity, serializeHashIdentity } from '../../src/wire'

describe('hash identity', () => {
  it('round-trips the canonical serialized identity', () => {
    const factory = xxh64(7n)
    const serialized = serializeHashIdentity(factory)
    const restored = hashFromIdentity(deserializeHashIdentity(serialized))

    expect(serialized).toEqual({ kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: '7' })
    expect(JSON.stringify(serialized)).toBe(`{"kind":"xxh64","version":"${HASH_IDENTITY_VERSION}","seed":"7"}`)
    expect(restored.bytes(Uint8Array.of(1, 2, 3))).toBe(factory.bytes(Uint8Array.of(1, 2, 3)))
  })

  it.each([
    null,
    [[]], // An array row supplies positional arguments. Pass the empty array as one argument.
    { kind: 'xxh64' },
    { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: 0 },
    { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: '-1' },
    { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: '01' },
    { kind: 'xxh3-64', version: HASH_IDENTITY_VERSION, seed: '0' },
    { kind: 'xxh64', version: '0.0.1', seed: '0' },
    { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: '0', extra: true },
  ])('rejects invalid serialized identity %#', (value) => {
    expect(() => deserializeHashIdentity(value)).toThrow(HashParseError)
  })

  it('restores an identity persisted under the first identity version', () => {
    const restored = hashFromIdentity(deserializeHashIdentity({ kind: 'xxh64', version: '0.1.0', seed: '7' }))

    expect(restored.bytes(Uint8Array.of(1, 2, 3))).toBe(xxh64(7n).bytes(Uint8Array.of(1, 2, 3)))
  })
})
