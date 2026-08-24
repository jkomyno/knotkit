import {
  type SegmentedTrie,
  SegmentedTrieParseError,
  deserializeSegmentedTrie,
  segmentedTrie,
  segmentedTrieCompressed,
  serializeSegmentedTrie,
} from 'src'
import { captureError, entry, factories, throughJson } from './helpers/harness'

describe.each(factories)('serialization of %s', (_name, create) => {
  it('round-trips size, values, and iteration order', () => {
    const trie = create([entry('a', 1), entry('b_c', 2), entry('b', 3), { segments: [], value: 4 }])

    const restored = deserializeSegmentedTrie(serializeSegmentedTrie(trie), create)

    expect(restored.size).toBe(trie.size)
    expect(restored.kind).toBe(trie.kind)
    expect([...restored.entries()]).toEqual([...trie.entries()])
  })

  it('round-trips an empty trie', () => {
    const serialized = serializeSegmentedTrie(create<number>())

    expect(serialized).toEqual({ schemaVersion: 1, kind: create().kind, entries: [] })

    const restored = deserializeSegmentedTrie(serialized, create)

    expect(restored.size).toBe(0)
    expect([...restored.keys()]).toEqual([])
  })

  it('round-trips a single entry', () => {
    const serialized = serializeSegmentedTrie(create([entry('only', 'value')]))

    expect(serialized).toEqual({
      schemaVersion: 1,
      kind: create().kind,
      entries: [{ segments: ['only'], value: 'value' }],
    })

    const restored = deserializeSegmentedTrie(serialized, create)

    expect(restored.size).toBe(1)
    expect(restored.get(['only'])).toBe('value')
  })

  it('restores longestPrefix answers unchanged', () => {
    const trie = create([entry('google', 1), entry('google_analytics', 2)])
    const restored = deserializeSegmentedTrie(serializeSegmentedTrie(trie), create)

    expect(restored.longestPrefix(['google', 'analytics', 'run'])).toEqual({
      segments: ['google', 'analytics'],
      value: 2,
    })
    expect(restored.longestPrefix(['zillow'])).toBeUndefined()
  })

  it('captures a value that later mutations do not change', () => {
    const trie = create([entry('a', 1), entry('a_b', 2)])
    const serialized = serializeSegmentedTrie(trie)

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
    const restored = deserializeSegmentedTrie(serializeSegmentedTrie(trie), create)

    trie.set(['b'], 2)

    expect(restored.size).toBe(1)
    expect(restored.has(['b'])).toBe(false)

    restored.set(['c'], 3)

    expect(trie.size).toBe(2)
    expect(trie.has(['c'])).toBe(false)
  })

  it('re-serializes a restored trie identically', () => {
    const trie = create([entry('b_c', 1), entry('a', 2), entry('b', 3)])

    const serialized = serializeSegmentedTrie(trie)

    expect(serializeSegmentedTrie(deserializeSegmentedTrie(serialized, create))).toEqual(serialized)
  })

  it('round-trips after deletes that prune and split branches', () => {
    const trie = create([entry('a_b_c', 1), entry('a_b', 2), entry('x', 3)])

    trie.delete(['a', 'b', 'c'])
    trie.delete(['a', 'b'])
    trie.set(['y'], 4)

    const restored = deserializeSegmentedTrie(serializeSegmentedTrie(trie), create)

    expect([...restored.entries()]).toEqual([
      { segments: ['x'], value: 3 },
      { segments: ['y'], value: 4 },
    ])
    expect(restored.longestPrefix(['a', 'b'])).toBeUndefined()
  })
})

describe('serialization determinism', () => {
  it('repeats the same output for an unchanged trie', () => {
    const trie = segmentedTrie([entry('a', 1)])

    expect(serializeSegmentedTrie(trie)).toEqual(serializeSegmentedTrie(trie))
  })

  it('produces deep-equal output for tries with the same iteration order', () => {
    const left = segmentedTrie([entry('a', 1), entry('b', 2)])
    const right = segmentedTrie([entry('a', 1), entry('b', 2), entry('tmp', 0)])

    right.delete(['tmp'])

    expect(serializeSegmentedTrie(left)).toEqual(serializeSegmentedTrie(right))
  })

  it('distinguishes tries with different entries or order', () => {
    const left = segmentedTrie([entry('a', 1), entry('b', 2)])
    const right = segmentedTrie([entry('b', 2), entry('a', 1)])

    expect(serializeSegmentedTrie(left)).not.toEqual(serializeSegmentedTrie(right))

    right.delete(['a'])
    right.set(['a'], 1)

    expect(serializeSegmentedTrie(left)).not.toEqual(serializeSegmentedTrie(right))
  })
})

describe('transport safety', () => {
  it('survives JSON round-tripping', () => {
    const trie = segmentedTrie([entry('a_b', 1), { segments: [], value: 2 }])

    const serialized = serializeSegmentedTrie(trie)
    const parsed = throughJson(serialized)
    const restored = deserializeSegmentedTrie(parsed)

    expect(parsed).toEqual(serialized)
    expect([...restored.entries()]).toEqual([...trie.entries()])
  })

  it('survives JSON round-tripping for object values', () => {
    const trie = segmentedTrie<{ readonly id: number }>([{ segments: ['k'], value: { id: 1 } }])

    const restored = deserializeSegmentedTrie(throughJson(serializeSegmentedTrie(trie)))

    expect(restored.get(['k'])).toEqual({ id: 1 })
  })

  it('survives structuredClone', () => {
    const trie = segmentedTrie([entry('a', 1)])

    const serialized = serializeSegmentedTrie(trie)
    const cloned = structuredClone(serialized)
    const restored = deserializeSegmentedTrie(cloned)

    expect(cloned).toEqual(serialized)
    expect([...restored.entries()]).toEqual([...trie.entries()])
  })
})

/** Decode a malformed payload and return the parse error's code. */
const codeOf = (payload: unknown): string => {
  const error = captureError(() => deserializeSegmentedTrie(payload))

  expect(error).toBeInstanceOf(SegmentedTrieParseError)

  return (error as SegmentedTrieParseError).code
}

describe('deserializeSegmentedTrie validation', () => {
  it('rejects missing and unsupported schema versions', () => {
    for (const schemaVersion of [undefined, 0, 2, '1']) {
      const error = captureError(() => deserializeSegmentedTrie({ schemaVersion, kind: 'segment', entries: [] }))

      expect(error).toBeInstanceOf(SegmentedTrieParseError)
      expect((error as SegmentedTrieParseError).code).toBe('UNSUPPORTED_SCHEMA_VERSION')
    }
  })

  it.each(['schemaVersion', 'kind'] as const)('keeps control of errors for an unstringifiable %s', (field) => {
    const hostile = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }
    const payload = { schemaVersion: 1, kind: 'segment', entries: [], [field]: hostile }
    const error = captureError(() => deserializeSegmentedTrie(payload))

    expect(error).toBeInstanceOf(SegmentedTrieParseError)
    expect(error).toMatchObject({
      code: field === 'schemaVersion' ? 'UNSUPPORTED_SCHEMA_VERSION' : 'UNKNOWN_KIND',
      message: expect.stringContaining('[unstringifiable]'),
    })
  })

  it('keeps the static value type of a typed serialized value', () => {
    const restored = deserializeSegmentedTrie(serializeSegmentedTrie(segmentedTrie([entry('a', 1)])))

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<number>>()
  })

  it('returns unknown values for untyped input', () => {
    const decoded: unknown = JSON.parse('{"schemaVersion":1,"kind":"segment","entries":[{"segments":["a"],"value":1}]}')
    const restored = deserializeSegmentedTrie(decoded)

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<unknown>>()
    expect(restored.get(['a'])).toBe(1)
  })

  it('returns typed values after validating untyped input', () => {
    const decoded: unknown = JSON.parse(
      '{"schemaVersion":1,"kind":"segment","entries":[{"segments":["a"],"value":"x"}]}',
    )
    const restored = deserializeSegmentedTrie(decoded, {
      isValue: (value): value is string => typeof value === 'string',
    })

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<string>>()
    expect(restored.get(['a'])).toBe('x')
  })

  it('combines runtime value validation with a factory override', () => {
    const decoded: unknown = JSON.parse('{"schemaVersion":1,"kind":"segment","entries":[{"segments":["a"],"value":1}]}')
    const restored = deserializeSegmentedTrie(decoded, {
      isValue: (value): value is number => typeof value === 'number',
      create: segmentedTrieCompressed,
    })

    expectTypeOf(restored).toEqualTypeOf<SegmentedTrie<number>>()
    expect(restored.kind).toBe('compressed')
    expect(restored.get(['a'])).toBe(1)
  })

  it('rejects a value that fails runtime validation', () => {
    const decoded: unknown = { schemaVersion: 1, kind: 'segment', entries: [{ segments: ['a'], value: 'x' }] }

    expect(() =>
      deserializeSegmentedTrie(decoded, { isValue: (value): value is number => typeof value === 'number' }),
    ).toThrow('Value at index 0 failed validation')
  })

  it('rejects malformed outer data', () => {
    expect(() => deserializeSegmentedTrie(null)).toThrow('must be an object')
    expect(() => deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries: 'not-an-array' })).toThrow(
      'must carry an entries array',
    )
    expect(() => deserializeSegmentedTrie({ schemaVersion: 1, kind: 'custom', entries: [] })).toThrow(
      'Unknown segmented-trie kind: custom',
    )
  })

  it('rejects a malformed entry shape', () => {
    expect(() => deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries: ['a'] })).toThrow(
      'Serialized entry at index 0 must be an object carrying a segments array',
    )
    expect(() => deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries: [{ value: 1 }] })).toThrow(
      'Serialized entry at index 0 must be an object carrying a segments array',
    )
  })

  it('rejects a non-string segment', () => {
    expect(() =>
      deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries: [{ segments: ['a', 5], value: 1 }] }),
    ).toThrow('Segment at index 1 of serialized entry 0 is not a string')
  })

  it('rejects the holes of a sparse segments array', () => {
    const segments = ['a', 'b']
    segments.length = 3 // index 2 is now a hole, which reads as `undefined`

    expect(() =>
      deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries: [{ segments, value: 1 }] }),
    ).toThrow('Segment at index 2 of serialized entry 0 is not a string')
  })

  it('rejects a repeated key, naming both positions', () => {
    const entries = [
      { segments: ['a'], value: 1 },
      { segments: ['b'], value: 2 },
      { segments: ['a'], value: 3 },
    ]

    expect(() => deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries })).toThrow(
      'Serialized entry at index 2 repeats the key first stored at index 0',
    )
  })

  it('accepts an empty serialized value', () => {
    const restored = deserializeSegmentedTrie({ schemaVersion: 1, kind: 'segment', entries: [] })

    expect(restored.size).toBe(0)
  })

  it('accepts the empty key and empty segments in decoded data', () => {
    const restored = deserializeSegmentedTrie({
      schemaVersion: 1,
      kind: 'segment',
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
    const restored = deserializeSegmentedTrie(serializeSegmentedTrie(segmentedTrie([entry('a', 1)])))

    expect(restored.kind).toBe('segment')
  })

  it('accepts a factory override for typed input', () => {
    const serialized = serializeSegmentedTrie(segmentedTrie([entry('a', 1)]))
    const restored = deserializeSegmentedTrie(serialized, segmentedTrie)

    expect(restored.get(['a'])).toBe(1)
  })

  it('rejects a malformed payload with a SegmentedTrieParseError carrying a machine-readable code', () => {
    const error = captureError(() => deserializeSegmentedTrie({ schemaVersion: 1, kind: 'custom', entries: [] }))

    expect(error).toBeInstanceOf(SegmentedTrieParseError)
    expect((error as SegmentedTrieParseError)._tag).toBe('ParseError')
    expect((error as SegmentedTrieParseError).packageName).toBe('@knotkit/trie')
    expect((error as SegmentedTrieParseError).code).toBe('UNKNOWN_KIND')
  })

  it('covers every parse rejection with its own code', () => {
    expect(codeOf(null)).toBe('INVALID_SHAPE')
    expect(codeOf({ schemaVersion: 1, kind: 'custom', entries: [] })).toBe('UNKNOWN_KIND')
    expect(codeOf({ schemaVersion: 1, kind: 'segment' })).toBe('MISSING_ENTRIES')
    expect(codeOf({ schemaVersion: 1, kind: 'segment', entries: [7] })).toBe('INVALID_ENTRY')
    expect(codeOf({ schemaVersion: 1, kind: 'segment', entries: [{ segments: [7], value: 1 }] })).toBe(
      'INVALID_SEGMENT',
    )
    expect(
      codeOf({
        schemaVersion: 1,
        kind: 'segment',
        entries: [
          { segments: ['a'], value: 1 },
          { segments: ['a'], value: 2 },
        ],
      }),
    ).toBe('DUPLICATE_KEY')

    const invalidValueError = captureError(() =>
      deserializeSegmentedTrie(
        { schemaVersion: 1, kind: 'segment', entries: [{ segments: ['a'], value: 'x' }] },
        {
          isValue: (value): value is number => typeof value === 'number',
        },
      ),
    )

    expect((invalidValueError as SegmentedTrieParseError).code).toBe('INVALID_VALUE')
  })
})
