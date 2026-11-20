import { HASH_PACKAGE_VERSION, HashParseError, hashFromIdentity, xxh64 } from 'src'
import { deserializeHashIdentity, serializeHashIdentity } from 'src/wire'

describe('hash identity', () => {
  it('round-trips the canonical serialized identity', () => {
    const factory = xxh64(7n)
    const serialized = serializeHashIdentity(factory)
    const restored = hashFromIdentity(deserializeHashIdentity(serialized))

    expect(serialized).toEqual({ kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: '7' })
    expect(JSON.stringify(serialized)).toBe(`{"kind":"xxh64","version":"${HASH_PACKAGE_VERSION}","seed":"7"}`)
    expect(restored.bytes(Uint8Array.of(1, 2, 3))).toBe(factory.bytes(Uint8Array.of(1, 2, 3)))
  })

  it.each([
    null,
    [],
    { kind: 'xxh64' },
    { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: 0 },
    { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: '-1' },
    { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: '01' },
    { kind: 'xxh3-64', version: HASH_PACKAGE_VERSION, seed: '0' },
    { kind: 'xxh64', version: '0.0.1', seed: '0' },
    { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: '0', extra: true },
  ])('rejects invalid serialized identity %#', (value) => {
    expect(() => deserializeHashIdentity(value)).toThrow(HashParseError)
  })
})
