import { describe, expect, expectTypeOf, it } from 'bun:test'
import { type SegmentedTrie, TrieParseError, uncompressedSegmentedTrie, compressedSegmentedTrie } from '../../src'
import { deserializeSegmentedTrieJson, serializeSegmentedTrieJson } from '../../src/wire'
import { captureError, entry, factories, throughJson } from './helpers/harness'

describe.each(factories)('serialization of %s', (_name, create) => {
  it('round-trips size, values, and iteration order', () => {
    const trie = create([entry('a', 1), entry('b_c', 2), entry('b', 3), { segments: [], value: 4 }])
    const restored = deserializeSegmentedTrieJson(serializeSegmentedTrieJson(trie), create)

    expect(restored.size).toBe(trie.size)
    expect(restored.kind).toBe(trie.kind)
    expect([...restored.entries()]).toEqual([...trie.entries()])
  })

  it('round-trips an empty trie', () => {
    const serialized = serializeSegmentedTrieJson(create<number>())

    expect(serialized).toEqual({ schemaVersion: 1, kind: create().kind, entries: [] })

    const restored = deserializeSegmentedTrieJson(serialized, create)

    expect(restored.size).toBe(0)
    expect([...restored.keys()]).toEqual([])
  })

  it('rejects a trie whose kind no layout claims', () => {
    // The one guard a caller can reach only by forging the discriminant: a value
    // that is structurally a trie but reports a kind this package does not ship.
    const forged = { ...create([entry('only', 1)]), kind: 'bogus' } as unknown as SegmentedTrie<number>

    expect(captureError(() => serializeSegmentedTrieJson(forged))).toMatchObject({
      code: 'FOREIGN_STRUCTURE',
      moduleName: 'knotkit/trie',
    })
  })

  it('round-trips a single entry', () => {
    const serialized = serializeSegmentedTrieJson(create([entry('only', 'value')]))

    expect(serialized).toEqual({
      schemaVersion: 1,
      kind: create().kind,
      entries: [{ segments: ['only'], value: 'value' }],
    })

    const restored = deserializeSegmentedTrieJson(serialized, create)

    expect(restored.size).toBe(1)
    expect(restored.get(['only'])).toBe('value')
  })

  it('restores longestPrefix answers unchanged', () => {
    const trie = create([entry('google', 1), entry('google_analytics', 2)])
    const restored = deserializeSegmentedTrieJson(serializeSegmentedTrieJson(trie), create)

    expect(restored.longestPrefix(['google', 'analytics', 'run'])).toEqual({
      segments: ['google', 'analytics'],
      value: 2,
    })
    expect(restored.longestPrefix(['zillow'])).toBeUndefined()
  })

  it('captures a value that later mutations do not change', () => {
    const trie = create([entry('a', 1), entry('a_b', 2)])
    const serialized = serializeSegmentedTrieJson(trie)

    trie.delete(['a', 'b'])
    trie.set(['c'], 3)

    expect(serialized).toEqual({
      schemaVersion: 1,
      kind: create().kind,
      entries: [
        { segments: ['a'], value: 1 },
        { segments: ['a', 'b'], value: 2 },
      ],
    })
  })

  it('restores a structure independent of its source', () => {
    const trie = create([entry('a', 1)])
    const restored = deserializeSegmentedTrieJson(serializeSegmentedTrieJson(trie), create)

    trie.set(['b'], 2)

    expect(restored.size).toBe(1)
    expect(restored.has(['b'])).toBe(false)

    restored.set(['c'], 3)

    expect(trie.size).toBe(2)
    expect(trie.has(['c'])).toBe(false)
  })

  it('re-serializes a restored trie identically', () => {
    const trie = create([entry('b_c', 1), entry('a', 2), entry('b', 3)])
    const serialized = serializeSegmentedTrieJson(trie)

    expect(serializeSegmentedTrieJson(deserializeSegmentedTrieJson(serialized, create))).toEqual(serialized)
  })

  it('round-trips after deletes that prune and split branches', () => {
    const trie = create([entry('a_b_c', 1), entry('a_b', 2), entry('x', 3)])

    trie.delete(['a', 'b', 'c'])
    trie.delete(['a', 'b'])
    trie.set(['y'], 4)

    const restored = deserializeSegmentedTrieJson(serializeSegmentedTrieJson(trie), create)

    expect([...restored.entries()]).toEqual([
      { segments: ['x'], value: 3 },
      { segments: ['y'], value: 4 },
    ])
    expect(restored.longestPrefix(['a', 'b'])).toBeUndefined()
  })
})

describe('serialization determinism', () => {
  it('produces deep-equal output for tries with the same iteration order', () => {
    const left = uncompressedSegmentedTrie([entry('a', 1), entry('b', 2)])
    const right = uncompressedSegmentedTrie([entry('a', 1), entry('b', 2), entry('tmp', 0)])

    right.delete(['tmp'])

    expect(serializeSegmentedTrieJson(left)).toEqual(serializeSegmentedTrieJson(right))
  })

  it('distinguishes tries with different entries or order', () => {
    const left = uncompressedSegmentedTrie([entry('a', 1), entry('b', 2)])
    const right = uncompressedSegmentedTrie([entry('b', 2), entry('a', 1)])

    expect(serializeSegmentedTrieJson(left)).not.toEqual(serializeSegmentedTrieJson(right))

    right.delete(['a'])
    right.set(['a'], 1)

    expect(serializeSegmentedTrieJson(left)).not.toEqual(serializeSegmentedTrieJson(right))
  })
})

describe('transport safety', () => {
  it('survives JSON round-tripping', () => {
    const trie = uncompressedSegmentedTrie([entry('a_b', 1), { segments: [], value: 2 }])
    const serialized = serializeSegmentedTrieJson(trie)
    const parsed = throughJson(serialized)
    const restored = deserializeSegmentedTrieJson(parsed)

    expect(parsed).toEqual(serialized)
    expect([...restored.entries()]).toEqual([...trie.entries()])
  })

  it('survives JSON round-tripping for object values', () => {
    const trie = uncompressedSegmentedTrie<{ readonly id: number }>([{ segments: ['k'], value: { id: 1 } }])
    const restored = deserializeSegmentedTrieJson(throughJson(serializeSegmentedTrieJson(trie)))

    expect(restored.get(['k'])).toEqual({ id: 1 })
  })

  it('survives structuredClone', () => {
    const trie = uncompressedSegmentedTrie([entry('a', 1)])
    const serialized = serializeSegmentedTrieJson(trie)
    const cloned = structuredClone(serialized)
    const restored = deserializeSegmentedTrieJson(cloned)

    expect(cloned).toEqual(serialized)
    expect([...restored.entries()]).toEqual([...trie.entries()])
  })

  it('keeps canonical projection and entry key order', () => {
    const serialized = serializeSegmentedTrieJson(uncompressedSegmentedTrie([entry('a', 1)]))

    expect(Object.keys(serialized)).toEqual(['schemaVersion', 'kind', 'entries'])
    expect(Object.keys(serialized.entries[0])).toEqual(['segments', 'value'])
  })
})

const codeOf = (payload: unknown): string => {
  const error = captureError(() => deserializeSegmentedTrieJson(payload))

  expect(error).toBeInstanceOf(TrieParseError)

  return (error as TrieParseError).code
}

describe('deserializeSegmentedTrieJson validation', () => {
  it('rejects missing and unsupported schema versions', () => {
    for (const schemaVersion of [undefined, 0, 2, '1']) {
      const error = captureError(() =>
        deserializeSegmentedTrieJson({ schemaVersion, kind: 'uncompressed', entries: [] }),
      )

      expect(error).toBeInstanceOf(TrieParseError)
      expect(error).toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    }
  })

  it.each(['schemaVersion', 'kind'] as const)('keeps control of errors for an unstringifiable %s', (field) => {
    const hostile = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }
    const payload = { schemaVersion: 1, kind: 'uncompressed', entries: [], [field]: hostile }
    const error = captureError(() => deserializeSegmentedTrieJson(payload))

    expect(error).toBeInstanceOf(TrieParseError)
    expect(error).toMatchObject({
      code: field === 'schemaVersion' ? 'UNSUPPORTED_SCHEMA_VERSION' : 'UNKNOWN_KIND',
      message: expect.stringContaining('[unstringifiable]'),
    })
  })

  it('keeps the static value type of a typed serialized value', () => {
    const restored = deserializeSegmentedTrieJson(
      serializeSegmentedTrieJson(uncompressedSegmentedTrie([entry('a', 1)])),
    )

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<number>>()
  })

  it('returns unknown values for untyped input', () => {
    const decoded: unknown = JSON.parse(
      '{"schemaVersion":1,"kind":"uncompressed","entries":[{"segments":["a"],"value":1}]}',
    )
    const restored = deserializeSegmentedTrieJson(decoded)

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<unknown>>()
    expect(restored.get(['a'])).toBe(1)
  })

  it('returns typed values after validating untyped input', () => {
    const decoded: unknown = JSON.parse(
      '{"schemaVersion":1,"kind":"uncompressed","entries":[{"segments":["a"],"value":"x"}]}',
    )
    const restored = deserializeSegmentedTrieJson(decoded, {
      isValue: (value): value is string => typeof value === 'string',
    })

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<string>>()
    expect(restored.get(['a'])).toBe('x')
  })

  it('combines runtime value validation with a factory override', () => {
    const decoded: unknown = JSON.parse(
      '{"schemaVersion":1,"kind":"uncompressed","entries":[{"segments":["a"],"value":1}]}',
    )
    const restored = deserializeSegmentedTrieJson(decoded, {
      isValue: (value): value is number => typeof value === 'number',
      create: compressedSegmentedTrie,
    })

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<number>>()
    expect(restored.kind).toBe('compressed')
    expect(restored.get(['a'])).toBe(1)
  })

  it('rejects a value that fails runtime validation', () => {
    const decoded: unknown = { schemaVersion: 1, kind: 'uncompressed', entries: [{ segments: ['a'], value: 'x' }] }

    expect(() =>
      deserializeSegmentedTrieJson(decoded, { isValue: (value): value is number => typeof value === 'number' }),
    ).toThrow('Value at index 0 failed validation')
  })

  it('rejects malformed outer data', () => {
    expect(() => deserializeSegmentedTrieJson(null)).toThrow('must be an object')
    expect(() =>
      deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'uncompressed', entries: 'not-an-array' }),
    ).toThrow('must carry an entries array')
    expect(() => deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'custom', entries: [] })).toThrow(
      'Unknown segmented-trie kind: custom',
    )
  })

  it('rejects a malformed entry shape', () => {
    expect(() => deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'uncompressed', entries: ['a'] })).toThrow(
      'Serialized entry at index 0 must be an object carrying a segments array',
    )
    expect(() =>
      deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'uncompressed', entries: [{ value: 1 }] }),
    ).toThrow('Serialized entry at index 0 must be an object carrying a segments array')
  })

  it('rejects a non-string segment', () => {
    expect(() =>
      deserializeSegmentedTrieJson({
        schemaVersion: 1,
        kind: 'uncompressed',
        entries: [{ segments: ['a', 5], value: 1 }],
      }),
    ).toThrow('Segment at index 1 of serialized entry 0 is not a string')
  })

  it('rejects the holes of a sparse segments array', () => {
    const segments = ['a', 'b']

    segments.length = 3

    expect(() =>
      deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'uncompressed', entries: [{ segments, value: 1 }] }),
    ).toThrow('Segment at index 2 of serialized entry 0 is not a string')
  })

  it('rejects a repeated key, naming both positions', () => {
    const entries = [
      { segments: ['a'], value: 1 },
      { segments: ['b'], value: 2 },
      { segments: ['a'], value: 3 },
    ]

    expect(() => deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'uncompressed', entries })).toThrow(
      'Serialized entry at index 2 repeats the key first stored at index 0',
    )
  })

  it('accepts an empty serialized value', () => {
    const restored = deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'uncompressed', entries: [] })

    expect(restored.size).toBe(0)
  })

  it('accepts the empty key and empty segments in decoded data', () => {
    const restored = deserializeSegmentedTrieJson({
      schemaVersion: 1,
      kind: 'uncompressed',
      entries: [
        { segments: [], value: 1 },
        { segments: ['a', ''], value: 2 },
      ],
    })

    expect(restored.size).toBe(2)
    expect(restored.longestPrefix(['anything'])).toEqual({ segments: [], value: 1 })
    expect(restored.get(['a', ''])).toBe(2)
  })

  it('restores the serialized implementation by default', () => {
    const restored = deserializeSegmentedTrieJson(
      serializeSegmentedTrieJson(uncompressedSegmentedTrie([entry('a', 1)])),
    )

    expect(restored.kind).toBe('uncompressed')
  })

  it('accepts a factory override for typed input', () => {
    const serialized = serializeSegmentedTrieJson(uncompressedSegmentedTrie([entry('a', 1)]))
    const restored = deserializeSegmentedTrieJson(serialized, uncompressedSegmentedTrie)

    expect(restored.get(['a'])).toBe(1)
  })

  it('rejects a malformed payload with a TrieParseError carrying a machine-readable code', () => {
    const error = captureError(() => deserializeSegmentedTrieJson({ schemaVersion: 1, kind: 'custom', entries: [] }))

    expect(error).toBeInstanceOf(TrieParseError)
    expect(error).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/trie', code: 'UNKNOWN_KIND' })
  })

  it('covers every parse rejection with its own code', () => {
    expect(codeOf(null)).toBe('INVALID_SHAPE')
    expect(codeOf({ schemaVersion: 1, kind: 'custom', entries: [] })).toBe('UNKNOWN_KIND')
    expect(codeOf({ schemaVersion: 1, kind: 'uncompressed' })).toBe('MISSING_ENTRIES')
    expect(codeOf({ schemaVersion: 1, kind: 'uncompressed', entries: [7] })).toBe('INVALID_ENTRY')
    expect(codeOf({ schemaVersion: 1, kind: 'uncompressed', entries: [{ segments: [7], value: 1 }] })).toBe(
      'INVALID_SEGMENT',
    )
    expect(
      codeOf({
        schemaVersion: 1,
        kind: 'uncompressed',
        entries: [
          { segments: ['a'], value: 1 },
          { segments: ['a'], value: 2 },
        ],
      }),
    ).toBe('DUPLICATE_KEY')

    const invalidValueError = captureError(() =>
      deserializeSegmentedTrieJson(
        { schemaVersion: 1, kind: 'uncompressed', entries: [{ segments: ['a'], value: 'x' }] },
        {
          isValue: (value): value is number => typeof value === 'number',
        },
      ),
    )

    expect(invalidValueError).toMatchObject({ code: 'INVALID_VALUE' })
  })
})
