import { describe, expect, it } from 'bun:test'
import { binaryFuse16StaticFilter, binaryFuse8StaticFilter } from '../../src'
import { serializeStaticFilter } from '../../src/wire'
import { captureError, distinctCount, factories, invalidInput, keys, utf8 } from './helpers/harness'

function* generateKeys(count: number): Generator<Uint8Array> {
  yield* keys(count)
}

const SIZES = [0, 1, 2, 3, 4, 5, 7, 10, 16, 50, 100, 1_000, 10_000, 50_000] as const

describe.each(factories)('%s', (kind, create) => {
  it.each(SIZES)('answers true for every one of %i keys', (count) => {
    const values = keys(count)
    const filter = create(values)

    expect(filter.kind).toBe(kind)
    expect(filter.size).toBe(count)
    expect(values.every((key) => filter.mightContain(key))).toBe(true)
  })

  it('reports the fingerprint width, the byte length, and the theoretical false-positive rate', () => {
    const filter = create(keys(1_000))
    const bits = kind === 'binary-fuse-8' ? 8 : 16

    expect(filter.fingerprintBits).toBe(bits)
    expect(filter.falsePositiveRateEstimate).toBe(2 ** -bits)
    expect(filter.byteLength % (bits / 8)).toBe(0)
    expect(filter.byteLength).toBeGreaterThanOrEqual((1_000 * bits) / 8)
  })

  it('spends at most 10.5 bits per key at 10,000 keys for each fingerprint byte', () => {
    const filter = create(keys(10_000))

    expect((filter.byteLength * 8) / 10_000 / (filter.fingerprintBits / 8)).toBeLessThanOrEqual(10.5)
  })

  it('builds an empty filter that holds no slots and answers false for every key', () => {
    const filter = create([])

    expect(filter.size).toBe(0)
    expect(filter.byteLength).toBe(0)
    expect(filter.falsePositiveRateEstimate).toBe(0)
    expect(filter.mightContain(new Uint8Array(0))).toBe(false)
    expect(keys(100).some((key) => filter.mightContain(key))).toBe(false)
  })

  it('counts repeated keys once and still answers true for each', () => {
    const values = [...keys(50), ...keys(50), utf8('key-1'), new Uint8Array(0), new Uint8Array(0)]
    const filter = create(values)

    expect(filter.size).toBe(51)
    expect(filter.size).toBe(distinctCount(values))
    expect(values.every((key) => filter.mightContain(key))).toBe(true)
  })

  it('answers true for the empty key and for keys that are prefixes of one another', () => {
    const values = [new Uint8Array(0), ...Array.from({ length: 64 }, (_, length) => new Uint8Array(length + 1).fill(7))]
    const filter = create(values)

    expect(values.every((key) => filter.mightContain(key))).toBe(true)
  })

  it('answers true for keys that differ only in their last byte', () => {
    const values = Array.from({ length: 256 }, (_, last) => Uint8Array.from([...utf8('tenant:42/object:'), last]))
    const filter = create(values)

    expect(values.every((key) => filter.mightContain(key))).toBe(true)
  })

  it('accepts any iterable of keys, such as a generator, read once', () => {
    const filter = create(generateKeys(20))

    expect(filter.size).toBe(20)
    expect(keys(20).every((key) => filter.mightContain(key))).toBe(true)
  })

  it('keeps no reference to the keys, so mutating them after the build changes no answer', () => {
    const values = keys(30)
    const filter = create(values)
    const copies = values.map((key) => key.slice())

    for (const key of values) {
      key.fill(0)
    }

    expect(copies.every((key) => filter.mightContain(key))).toBe(true)
  })

  it('builds byte-identical filters from the same keys and seed, whatever their order or repetition', () => {
    const values = keys(2_000)
    const reversed = values.toReversed()
    const repeated = [...values, ...values.slice(0, 500)]

    expect(serializeStaticFilter(create(reversed, { seed: 9n }))).toStrictEqual(
      serializeStaticFilter(create(values, { seed: 9n })),
    )
    expect(serializeStaticFilter(create(repeated, { seed: 9n }))).toStrictEqual(
      serializeStaticFilter(create(values, { seed: 9n })),
    )
  })

  it('builds a different filter under a different seed, which still answers true for every key', () => {
    const values = keys(500)
    const left = create(values, { seed: 1n })
    const right = create(values, { seed: 0xffff_ffff_ffff_ffffn })

    expect(serializeStaticFilter(left)).not.toStrictEqual(serializeStaticFilter(right))
    expect(values.every((key) => right.mightContain(key))).toBe(true)
  })

  it('is frozen', () => {
    expect(Object.isFrozen(create(keys(3)))).toBe(true)
  })

  it.each([
    ['a number', 7],
    ['null', null],
    ['undefined', undefined],
  ])('rejects keys that are %s as INVALID_KEYS', (_label, value) => {
    expect(captureError(() => create(value as unknown as Iterable<Uint8Array>))).toStrictEqual(
      invalidInput('INVALID_KEYS'),
    )
  })

  it.each([
    ['a string', 'key'],
    ['a number array', [1, 2]],
    ['an ArrayBuffer', new ArrayBuffer(2)],
  ])('rejects a key that is %s as INVALID_KEY, at build and at probe', (_label, raw: unknown) => {
    const filter = create(keys(3))
    const value = raw as Uint8Array

    expect(captureError(() => create([utf8('a'), value]))).toStrictEqual(invalidInput('INVALID_KEY'))
    expect(captureError(() => filter.mightContain(value))).toStrictEqual(invalidInput('INVALID_KEY'))
    expect(captureError(() => create([]).mightContain(value))).toStrictEqual(invalidInput('INVALID_KEY'))
  })

  it.each([
    ['a number', 1],
    ['negative', -1n],
    ['past 2^64 - 1', 1n << 64n],
  ])('rejects a seed that is %s as INVALID_SEED', (_label, seed) => {
    expect(captureError(() => create(keys(3), { seed: seed as bigint }))).toStrictEqual(invalidInput('INVALID_SEED'))
  })
})

describe('false-positive rate (keys = 10,000, absent probes = 50,000)', () => {
  const present = keys(10_000, 'present-')
  const absent = keys(50_000, 'absent-')

  it.each([
    ['binaryFuse8StaticFilter', binaryFuse8StaticFilter, 0.008],
    ['binaryFuse16StaticFilter', binaryFuse16StaticFilter, 0.0005],
  ] as const)('keeps %s under %f', (_name, create, ceiling) => {
    for (const seed of [0n, 1n, 2n]) {
      const filter = create(present, { seed })
      const rate = absent.filter((key) => filter.mightContain(key)).length / absent.length

      expect(rate).toBeLessThan(ceiling)
    }
  })

  it('sits within a factor of two of 2^-8 for binaryFuse8StaticFilter', () => {
    const filter = binaryFuse8StaticFilter(present)
    const rate = absent.filter((key) => filter.mightContain(key)).length / absent.length

    expect(rate).toBeGreaterThan(2 ** -8 / 2)
    expect(rate).toBeLessThan(2 ** -8 * 2)
  })
})
