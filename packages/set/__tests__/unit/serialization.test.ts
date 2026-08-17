import { type SnapshotSet, SnapshotSetParseError, deserialize, serialize, snapshotSet } from 'src'
import { captureError, throughJson } from './helpers/harness'

const isString = (value: unknown): value is string => typeof value === 'string'

/** Values in the query domain used across the round-trip checks below. */
const domain = ['a', 'b', 'c', 'd', 'z']

describe('round trip', () => {
  it('covers AE5: a set with several snapshots and a removed-then-re-added value round-trips every minted id', () => {
    const set = snapshotSet<string>()
    const ids: number[] = []

    set.add('a')
    set.add('b')
    ids.push(set.snapshot())
    set.remove('a')
    ids.push(set.snapshot())
    set.add('a')
    set.add('c')
    ids.push(set.snapshot())

    const restored = deserialize(serialize(set))

    for (const id of ids) {
      for (const value of domain) {
        expect(restored.hasAt(id, value)).toBe(set.hasAt(id, value))
      }

      expect([...restored.valuesAt(id)]).toEqual([...set.valuesAt(id)])
    }
  })

  it('matches size, has, values() order, and kind on the restored structure', () => {
    const set = snapshotSet(['a', 'b', 'c'])
    set.remove('b')

    const restored = deserialize(serialize(set))

    expect(restored.kind).toBe(set.kind)
    expect(restored.size).toBe(set.size)
    expect([...restored.values()]).toEqual([...set.values()])

    for (const value of domain) {
      expect(restored.has(value)).toBe(set.has(value))
    }
  })

  it('produces the same result through JSON.stringify/JSON.parse as a direct round trip', () => {
    const set = snapshotSet<string>()
    set.add('a')
    set.snapshot()
    set.remove('a')
    set.add('b')

    const direct = deserialize(serialize(set))
    const viaJson = deserialize(throughJson(serialize(set)))

    expect(serialize(viaJson)).toEqual(serialize(direct))
  })

  it('re-serializes a restored structure identically to the original payload', () => {
    const set = snapshotSet<string>()
    set.add('a')
    set.snapshot()
    set.add('b')
    set.remove('a')
    set.snapshot()

    const serialized = serialize(set)
    const restored = deserialize(serialized)

    expect(JSON.stringify(serialize(restored))).toBe(JSON.stringify(serialized))
  })

  it('round-trips an empty set with empty arrays and version 0', () => {
    const serialized = serialize(snapshotSet<string>())

    expect(serialized).toEqual({ kind: 'version-chain', values: [], history: [], snapshots: [], version: 0 })

    const restored = deserialize(serialized)

    expect(restored.size).toBe(0)
    expect([...restored.values()]).toEqual([])
  })

  it('does not change the captured payload when the original set is mutated afterward', () => {
    const set = snapshotSet<string>()
    set.add('a')
    set.snapshot()

    const serialized = serialize(set)
    const captured = JSON.stringify(serialized)

    set.add('b')
    set.remove('a')
    set.snapshot()

    expect(JSON.stringify(serialized)).toBe(captured)
  })

  it('mints an id on a restored structure greater than every restored id', () => {
    const set = snapshotSet<string>()
    set.add('a')
    const s1 = set.snapshot()
    set.add('b')
    const s2 = set.snapshot()

    const restored = deserialize(serialize(set))
    const next = restored.snapshot()

    expect(next).toBeGreaterThan(s1)
    expect(next).toBeGreaterThan(s2)
  })
})

describe('duplicate module copies', () => {
  it('serializes a set through a separately re-evaluated copy of the module', async () => {
    // Simulates two loaded copies of @knotkit/set in the same realm (a
    // hoisting mismatch, a bundler duplicating the package): resetting the
    // module registry and re-importing gives a fresh top-level module
    // evaluation, the same relationship a genuine duplicate copy would have
    // to the original. serialize() reads internal state through a
    // Symbol.for key, which resolves to the same symbol across both
    // evaluations, unlike a plain module-scoped Symbol() or WeakMap would.
    vi.resetModules()
    const duplicate: typeof import('src') = await import('src')

    const set = snapshotSet(['a'])
    set.snapshot()

    expect(duplicate.serialize(set)).toEqual({
      kind: 'version-chain',
      values: ['a'],
      history: [[1]],
      snapshots: [2],
      version: 2,
    })
  })
})

describe('untyped input', () => {
  it('returns a working SnapshotSet<unknown> without an isElement guard', () => {
    const serialized = serialize(snapshotSet(['a', 'b']))
    const decoded: unknown = JSON.parse(JSON.stringify(serialized))

    const restored: SnapshotSet<unknown> = deserialize(decoded)

    expect(restored.has('a')).toBe(true)
    expect(restored.size).toBe(2)
  })

  it('narrows the type and accepts a payload whose values all satisfy isElement', () => {
    const decoded: unknown = JSON.parse(JSON.stringify(serialize(snapshotSet(['a', 'b', 'c']))))

    const restored = deserialize(decoded, { isElement: isString })

    expect(restored.has('a')).toBe(true)
    expect([...restored.values()]).toEqual(['a', 'b', 'c'])
  })

  it('rejects a payload containing a value that fails the guard, naming the failing index', () => {
    const decoded: unknown = {
      kind: 'version-chain',
      values: ['a', 1, 'c'],
      history: [[1], [2], [3]],
      snapshots: [],
      version: 3,
    }

    expect(() => deserialize(decoded, { isElement: isString })).toThrow(/index 1/)
  })
})

describe('deserialize validation', () => {
  it('rejects a non-object payload', () => {
    expect(() => deserialize(null)).toThrow(/must be an object/)
    expect(() => deserialize(42)).toThrow(/must be an object/)
  })

  it('rejects an unknown kind, naming it', () => {
    expect(() => deserialize({ kind: 'hamt', values: [], history: [], snapshots: [], version: 0 })).toThrow(
      /Unknown snapshot-set kind: hamt/,
    )
  })

  it('rejects a values/history length mismatch, naming both counts', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a', 'b'], history: [[1]], snapshots: [], version: 1 }),
    ).toThrow(/value count 2 and history count 1/)
  })

  it('rejects a non-increasing history entry', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a'], history: [[3, 3]], snapshots: [], version: 3 }),
    ).toThrow(/not strictly increasing/)

    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a'], history: [[5, 2]], snapshots: [], version: 5 }),
    ).toThrow(/not strictly increasing/)
  })

  it('rejects a history entry above version', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a'], history: [[1, 5]], snapshots: [], version: 3 }),
    ).toThrow(/greater than the serialized version/)
  })

  it('rejects a snapshot id above version', () => {
    expect(() => deserialize({ kind: 'version-chain', values: [], history: [], snapshots: [10], version: 3 })).toThrow(
      /greater than the serialized version/,
    )
  })

  it('rejects a duplicate value', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a', 'a'], history: [[1], [2]], snapshots: [], version: 2 }),
    ).toThrow(/duplicate value at index 1/)
  })

  it('rejects a duplicate under SameValueZero, not reference equality', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: [0, -0], history: [[1], [2]], snapshots: [], version: 2 }),
    ).toThrow(/duplicate value/)

    expect(() =>
      deserialize({
        kind: 'version-chain',
        values: [Number.NaN, Number.NaN],
        history: [[1], [2]],
        snapshots: [],
        version: 2,
      }),
    ).toThrow(/duplicate value/)
  })

  it('rejects a values array that is not an array', () => {
    expect(() => deserialize({ kind: 'version-chain', values: 'a', history: [], snapshots: [], version: 0 })).toThrow(
      /must carry a values array/,
    )
  })

  it('rejects a history array that is not an array', () => {
    expect(() => deserialize({ kind: 'version-chain', values: [], history: 'a', snapshots: [], version: 0 })).toThrow(
      /must carry a history array/,
    )
  })

  it('rejects a snapshots array that is not an array of non-negative safe integers', () => {
    expect(() => deserialize({ kind: 'version-chain', values: [], history: [], snapshots: ['a'], version: 0 })).toThrow(
      /non-negative safe integers/,
    )

    expect(() => deserialize({ kind: 'version-chain', values: [], history: [], snapshots: [-1], version: 0 })).toThrow(
      /non-negative safe integers/,
    )

    expect(() => deserialize({ kind: 'version-chain', values: [], history: [], snapshots: [1.5], version: 2 })).toThrow(
      /non-negative safe integers/,
    )
  })

  it('rejects a version that is not a non-negative safe integer', () => {
    expect(() => deserialize({ kind: 'version-chain', values: [], history: [], snapshots: [], version: 'a' })).toThrow(
      /version that is a non-negative safe integer/,
    )

    expect(() => deserialize({ kind: 'version-chain', values: [], history: [], snapshots: [], version: -1 })).toThrow(
      /version that is a non-negative safe integer/,
    )
  })

  it('rejects a version at Number.MAX_SAFE_INTEGER, which the next mutation could not safely increment past', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: [], history: [], snapshots: [], version: Number.MAX_SAFE_INTEGER }),
    ).toThrow(/version that is a non-negative safe integer/)
  })

  it('rejects a history entry that is not an array of non-negative safe integers', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a'], history: ['x'], snapshots: [], version: 1 }),
    ).toThrow(/non-negative safe integers/)

    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a'], history: [[-1]], snapshots: [], version: 1 }),
    ).toThrow(/non-negative safe integers/)
  })

  it('rejects an empty history entry for a registered value', () => {
    expect(() =>
      deserialize({ kind: 'version-chain', values: ['a'], history: [[]], snapshots: [], version: 0 }),
    ).toThrow(/must not be empty/)
  })

  it('rejects a history whose first toggle version is not increasing across registry index', () => {
    // Individually each value's own history is strictly increasing and within
    // version, but 'c' (index 2) starts before 'b' (index 1) -- the cross-value
    // invariant registeredCountAtOrBefore's binary search depends on (KTD-4).
    expect(() =>
      deserialize({
        kind: 'version-chain',
        values: ['a', 'b', 'c'],
        history: [[1], [3], [2]],
        snapshots: [],
        version: 3,
      }),
    ).toThrow(/not greater than the previous value's first toggle version/)
  })

  it('rejects a malformed payload with a SnapshotSetParseError carrying a machine-readable code', () => {
    const error = captureError(() => deserialize({ kind: 'hamt', values: [], history: [], snapshots: [], version: 0 }))

    expect(error).toBeInstanceOf(SnapshotSetParseError)
    expect((error as SnapshotSetParseError)._tag).toBe('ParseError')
    expect((error as SnapshotSetParseError).code).toBe('UNKNOWN_KIND')
  })
})
