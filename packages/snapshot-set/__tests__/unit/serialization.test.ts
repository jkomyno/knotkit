import {
  type SnapshotSet,
  SnapshotSetParseError,
  deserializeSnapshotSetJson,
  serializeSnapshotSetJson,
  snapshotSet,
} from 'src'
import { captureError, throughJson } from './helpers/harness'

const isString = (value: unknown): value is string => typeof value === 'string'

/** Values in the query domain used across the round-trip checks below. */
const domain = ['a', 'b', 'c', 'd', 'z']

describe('round trip', () => {
  it('round-trips every minted id for a set with several snapshots and a removed-then-re-added value', () => {
    const set = snapshotSet<string>()
    const ids: number[] = []

    set.add('a')
    set.add('b')
    ids.push(set.createSnapshot())
    set.delete('a')
    ids.push(set.createSnapshot())
    set.add('a')
    set.add('c')
    ids.push(set.createSnapshot())

    const restored = deserializeSnapshotSetJson(serializeSnapshotSetJson(set))

    for (const id of ids) {
      for (const value of domain) {
        expect(restored.hasAt(id, value)).toBe(set.hasAt(id, value))
      }

      expect([...restored.valuesAt(id)]).toEqual([...set.valuesAt(id)])
    }
  })

  it('matches size, has, values() order, and kind on the restored structure', () => {
    const set = snapshotSet(['a', 'b', 'c'])
    set.delete('b')

    const restored = deserializeSnapshotSetJson(serializeSnapshotSetJson(set))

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
    set.createSnapshot()
    set.delete('a')
    set.add('b')

    const direct = deserializeSnapshotSetJson(serializeSnapshotSetJson(set))
    const viaJson = deserializeSnapshotSetJson(throughJson(serializeSnapshotSetJson(set)))

    expect(serializeSnapshotSetJson(viaJson)).toEqual(serializeSnapshotSetJson(direct))
  })

  it('keeps canonical keys and survives structuredClone', () => {
    const source = snapshotSet(['a', 'b'])
    source.createSnapshot()
    const serialized = serializeSnapshotSetJson(source)
    const cloned = structuredClone(serialized)
    const restored = deserializeSnapshotSetJson(cloned)

    expect(Object.keys(serialized)).toEqual(['schemaVersion', 'kind', 'values', 'history', 'snapshots', 'version'])
    expect(serializeSnapshotSetJson(restored)).toEqual(serialized)
  })

  it('re-serializes a restored structure identically to the original payload', () => {
    const set = snapshotSet<string>()
    set.add('a')
    set.createSnapshot()
    set.add('b')
    set.delete('a')
    set.createSnapshot()

    const serialized = serializeSnapshotSetJson(set)
    const restored = deserializeSnapshotSetJson(serialized)

    expect(JSON.stringify(serializeSnapshotSetJson(restored))).toBe(JSON.stringify(serialized))
  })

  it('round-trips an empty set with empty arrays and version 0', () => {
    const serialized = serializeSnapshotSetJson(snapshotSet<string>())

    expect(serialized).toEqual({
      schemaVersion: 1,
      kind: 'version-chain',
      values: [],
      history: [],
      snapshots: [],
      version: 0,
    })

    const restored = deserializeSnapshotSetJson(serialized)

    expect(restored.size).toBe(0)
    expect([...restored.values()]).toEqual([])
  })

  it('does not change the captured payload when the original set is mutated afterward', () => {
    const set = snapshotSet<string>()
    set.add('a')
    set.createSnapshot()

    const serialized = serializeSnapshotSetJson(set)
    const captured = JSON.stringify(serialized)

    set.add('b')
    set.delete('a')
    set.createSnapshot()

    expect(JSON.stringify(serialized)).toBe(captured)
  })

  it('mints an id on a restored structure greater than every restored id', () => {
    const set = snapshotSet<string>()
    set.add('a')
    const s1 = set.createSnapshot()
    set.add('b')
    const s2 = set.createSnapshot()

    const restored = deserializeSnapshotSetJson(serializeSnapshotSetJson(set))
    const next = restored.createSnapshot()

    expect(next).toBeGreaterThan(s1)
    expect(next).toBeGreaterThan(s2)
  })
})

describe('duplicate module copies', () => {
  it('serializes a set through a separately re-evaluated copy of the module', async () => {
    // Simulates two loaded copies of @knotkit/snapshot-set in the same realm (a
    // hoisting mismatch, a bundler duplicating the package): resetting the
    // module registry and re-importing gives a fresh top-level module
    // evaluation, the same relationship a genuine duplicate copy would have
    // to the original. serializeSnapshotSetJson() reads internal state through a
    // Symbol.for key, which resolves to the same symbol across both
    // evaluations, unlike a plain module-scoped Symbol() or WeakMap would.
    vi.resetModules()
    const duplicate: typeof import('src') = await import('src')

    const set = snapshotSet(['a'])
    set.createSnapshot()

    expect(duplicate.serializeSnapshotSetJson(set)).toEqual({
      schemaVersion: 1,
      kind: 'version-chain',
      values: ['a'],
      history: [[1]],
      snapshots: [2],
      version: 2,
    })
  })
})

describe('untyped input', () => {
  it('returns a working SnapshotSet<unknown> without an isValue guard', () => {
    const serialized = serializeSnapshotSetJson(snapshotSet(['a', 'b']))
    const decoded: unknown = JSON.parse(JSON.stringify(serialized))

    const restored: SnapshotSet<unknown> = deserializeSnapshotSetJson(decoded)

    expect(restored.has('a')).toBe(true)
    expect(restored.size).toBe(2)
  })

  it('narrows the type and accepts a payload whose values all satisfy isValue', () => {
    const decoded: unknown = JSON.parse(JSON.stringify(serializeSnapshotSetJson(snapshotSet(['a', 'b', 'c']))))

    const restored = deserializeSnapshotSetJson(decoded, { isValue: isString })

    expect(restored.has('a')).toBe(true)
    expect([...restored.values()]).toEqual(['a', 'b', 'c'])
  })

  it('rejects a payload containing a value that fails the guard, naming the failing index', () => {
    const decoded: unknown = {
      schemaVersion: 1,
      kind: 'version-chain',
      values: ['a', 1, 'c'],
      history: [[1], [2], [3]],
      snapshots: [],
      version: 3,
    }

    expect(() => deserializeSnapshotSetJson(decoded, { isValue: isString })).toThrow(/index 1/)
  })
})

describe('deserializeSnapshotSetJson validation', () => {
  it('rejects missing and unsupported schema versions', () => {
    for (const schemaVersion of [undefined, 0, 2, '1']) {
      const error = captureError(() =>
        deserializeSnapshotSetJson({
          schemaVersion,
          kind: 'version-chain',
          values: [],
          history: [],
          snapshots: [],
          version: 0,
        }),
      )

      expect(error).toBeInstanceOf(SnapshotSetParseError)
      expect(error).toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    }
  })

  it.each(['schemaVersion', 'kind'] as const)('keeps control of errors for an unstringifiable %s', (field) => {
    const hostile = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }
    const payload = {
      schemaVersion: 1,
      kind: 'version-chain',
      values: [],
      history: [],
      snapshots: [],
      version: 0,
      [field]: hostile,
    }
    const error = captureError(() => deserializeSnapshotSetJson(payload))

    expect(error).toBeInstanceOf(SnapshotSetParseError)
    expect(error).toMatchObject({
      code: field === 'schemaVersion' ? 'UNSUPPORTED_SCHEMA_VERSION' : 'UNKNOWN_KIND',
      message: expect.stringContaining('[unstringifiable]'),
    })
  })

  it('rejects a non-object payload', () => {
    expect(() => deserializeSnapshotSetJson(null)).toThrow(/must be an object/)
    expect(() => deserializeSnapshotSetJson(42)).toThrow(/must be an object/)
  })

  it('rejects an unknown kind, naming it', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'hamt',
        values: [],
        history: [],
        snapshots: [],
        version: 0,
      }),
    ).toThrow(/Unknown snapshot-set kind: hamt/)
  })

  it('rejects a values/history length mismatch, naming both counts', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a', 'b'],
        history: [[1]],
        snapshots: [],
        version: 1,
      }),
    ).toThrow(/value count 2 and history count 1/)
  })

  it('rejects a non-increasing history entry', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a'],
        history: [[3, 3]],
        snapshots: [],
        version: 3,
      }),
    ).toThrow(/not strictly increasing/)

    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a'],
        history: [[5, 2]],
        snapshots: [],
        version: 5,
      }),
    ).toThrow(/not strictly increasing/)
  })

  it('rejects a history entry above version', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a'],
        history: [[1, 5]],
        snapshots: [],
        version: 3,
      }),
    ).toThrow(/greater than the serialized version/)
  })

  it('rejects a snapshot id above version', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: [10],
        version: 3,
      }),
    ).toThrow(/greater than the serialized version/)
  })

  it('rejects a duplicate value', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a', 'a'],
        history: [[1], [2]],
        snapshots: [],
        version: 2,
      }),
    ).toThrow(/duplicate value at index 1/)
  })

  it('rejects a duplicate under SameValueZero, not reference equality', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [0, -0],
        history: [[1], [2]],
        snapshots: [],
        version: 2,
      }),
    ).toThrow(/duplicate value/)

    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [Number.NaN, Number.NaN],
        history: [[1], [2]],
        snapshots: [],
        version: 2,
      }),
    ).toThrow(/duplicate value/)
  })

  it('rejects a values array that is not an array', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: 'a',
        history: [],
        snapshots: [],
        version: 0,
      }),
    ).toThrow(/must carry a values array/)
  })

  it('rejects a history array that is not an array', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: 'a',
        snapshots: [],
        version: 0,
      }),
    ).toThrow(/must carry a history array/)
  })

  it('rejects a snapshots array that is not an array of non-negative safe integers', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: ['a'],
        version: 0,
      }),
    ).toThrow(/non-negative safe integers/)

    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: [-1],
        version: 0,
      }),
    ).toThrow(/non-negative safe integers/)

    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: [1.5],
        version: 2,
      }),
    ).toThrow(/non-negative safe integers/)
  })

  it('rejects a version that is not a non-negative safe integer', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: [],
        version: 'a',
      }),
    ).toThrow(/version that is a non-negative safe integer/)

    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: [],
        version: -1,
      }),
    ).toThrow(/version that is a non-negative safe integer/)
  })

  it('rejects a version at Number.MAX_SAFE_INTEGER, which the next mutation could not safely increment past', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: [],
        history: [],
        snapshots: [],
        version: Number.MAX_SAFE_INTEGER,
      }),
    ).toThrow(/version that is a non-negative safe integer/)
  })

  it('rejects a history entry that is not an array of non-negative safe integers', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a'],
        history: ['x'],
        snapshots: [],
        version: 1,
      }),
    ).toThrow(/non-negative safe integers/)

    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a'],
        history: [[-1]],
        snapshots: [],
        version: 1,
      }),
    ).toThrow(/non-negative safe integers/)
  })

  it('rejects an empty history entry for a registered value', () => {
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a'],
        history: [[]],
        snapshots: [],
        version: 0,
      }),
    ).toThrow(/must not be empty/)
  })

  it('rejects a history whose first toggle version is not increasing across registry index', () => {
    // Individually each value's own history is strictly increasing and within
    // version, but 'c' (index 2) starts before 'b' (index 1) -- the cross-value
    // invariant registeredCountAtOrBefore's binary search depends on.
    expect(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'version-chain',
        values: ['a', 'b', 'c'],
        history: [[1], [3], [2]],
        snapshots: [],
        version: 3,
      }),
    ).toThrow(/not greater than the previous value's first toggle version/)
  })

  it('rejects a malformed payload with a SnapshotSetParseError carrying a machine-readable code', () => {
    const error = captureError(() =>
      deserializeSnapshotSetJson({
        schemaVersion: 1,
        kind: 'hamt',
        values: [],
        history: [],
        snapshots: [],
        version: 0,
      }),
    )

    expect(error).toBeInstanceOf(SnapshotSetParseError)
    expect(error).toMatchObject({
      _tag: 'ParseError',
      packageName: '@knotkit/snapshot-set',
      code: 'UNKNOWN_KIND',
    })
  })
})
