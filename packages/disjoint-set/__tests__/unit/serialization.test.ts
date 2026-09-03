import {
  type DeserializedDisjointSet,
  type DisjointSet,
  type GrowableDisjointSet,
  DisjointSetInvalidInputError,
  DisjointSetParseError,
  objectDisjointSet,
  structOfArraysDisjointSet,
  deserializeDisjointSetJson,
  indexedDisjointSet,
  serializeDisjointSetJson,
} from 'src'
import { captureError, factories, throughJson } from './helpers/harness'
import { canonicalPartition } from './helpers/model'

const DUPLICATE = 'Element is already part of the disjoint set'
const LENGTH_MISMATCH = 'A serialized disjoint set must carry one label per element'
const isNumber = (value: unknown): value is number => typeof value === 'number'

/**
 * A view of the partition that ignores which member represents each set and in
 * which order the groups came out, so two structures with the same membership
 * compare equal.
 */
const partitionSignature = <T>(set: DisjointSet<T>): string => canonicalPartition(set.sets().values())

const serializedPartition = <T>(set: GrowableDisjointSet<T>) => {
  const { elements, labels } = serializeDisjointSetJson(set)
  return { elements, labels }
}

describe.each(factories)('serialization of %s', (_name, create) => {
  it('round-trips size, setCount, element order, and connectivity', () => {
    const set = create(['a', 'b', 'c', 'd', 'e'])
    set.unite('a', 'c')
    set.unite('c', 'e')
    set.unite('b', 'd')

    const elements = [...set.elements()]
    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(set), create)

    expect(restored.size).toBe(set.size)
    expect(restored.setCount).toBe(set.setCount)
    expect([...restored.elements()]).toEqual(elements)

    for (const x of elements) {
      for (const y of elements) {
        expect(restored.areConnected(x, y)).toBe(set.areConnected(x, y))
      }
    }

    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('restores membership without promising to restore the representative', () => {
    const set = create(['a', 'b', 'c'])
    set.unite('a', 'b')
    set.unite('b', 'c')

    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(set), create)
    const representative = restored.find('a')

    // Which member represents a set is an implementation detail, so the round
    // trip only owes membership: the representative must be some member of the
    // same set, not the one the source picked.
    expect(restored.has(representative)).toBe(true)
    expect(['a', 'b', 'c']).toContain(representative)
    expect(restored.areConnected('a', representative)).toBe(true)
    expect(restored.find('b')).toBe(representative)
    expect(restored.find('c')).toBe(representative)
  })

  it('round-trips an empty structure', () => {
    const serialized = serializeDisjointSetJson(create<string>())

    expect(serialized).toEqual({ schemaVersion: 1, kind: create().kind, elements: [], labels: [] })

    const restored = deserializeDisjointSetJson(serialized, create)

    expect(restored.size).toBe(0)
    expect(restored.setCount).toBe(0)
    expect([...restored.elements()]).toEqual([])
    expect(restored.sets()).toEqual(new Map())
  })

  it('round-trips a single element', () => {
    const serialized = serializeDisjointSetJson(create(['only']))

    expect(serialized).toEqual({ schemaVersion: 1, kind: create().kind, elements: ['only'], labels: [0] })

    const restored = deserializeDisjointSetJson(serialized, create)

    expect(restored.size).toBe(1)
    expect(restored.setCount).toBe(1)
    expect(restored.find('only')).toBe('only')
  })

  it('assigns labels from 0 in order of first appearance', () => {
    const set = create(['a', 'b', 'c', 'd'])
    set.unite('a', 'c')
    set.unite('b', 'd')

    expect(serializeDisjointSetJson(set)).toEqual({
      schemaVersion: 1,
      kind: create().kind,
      elements: ['a', 'b', 'c', 'd'],
      labels: [0, 1, 0, 1],
    })
  })

  it('labels every element of a fully merged structure 0', () => {
    const set = create(['a', 'b', 'c'])
    set.unite('a', 'b')
    set.unite('b', 'c')

    expect(serializeDisjointSetJson(set)).toEqual({
      schemaVersion: 1,
      kind: create().kind,
      elements: ['a', 'b', 'c'],
      labels: [0, 0, 0],
    })
  })

  it('labels singletons in insertion order', () => {
    expect(serializeDisjointSetJson(create(['a', 'b', 'c']))).toEqual({
      schemaVersion: 1,
      kind: create().kind,
      elements: ['a', 'b', 'c'],
      labels: [0, 1, 2],
    })
  })

  it('captures a value that later mutations do not change', () => {
    const set = create(['a', 'b', 'c'])
    const serialized = serializeDisjointSetJson(set)

    set.unite('a', 'b')
    set.add('d')
    set.unite('c', 'd')

    expect(serialized).toEqual({ schemaVersion: 1, kind: create().kind, elements: ['a', 'b', 'c'], labels: [0, 1, 2] })
  })

  it('restores a structure independent of its source', () => {
    const set = create(['a', 'b', 'c'])
    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(set), create)

    set.unite('a', 'b')

    expect(restored.areConnected('a', 'b')).toBe(false)
    expect(restored.setCount).toBe(3)

    restored.add('d')
    restored.unite('c', 'd')

    expect(set.has('d')).toBe(false)
    expect(set.size).toBe(3)
    expect(set.setCount).toBe(2)
  })

  it('re-serializes a restored structure identically', () => {
    const set = create(['a', 'b', 'c', 'd'])
    set.unite('b', 'd')

    const serialized = serializeDisjointSetJson(set)

    expect(serializeDisjointSetJson(deserializeDisjointSetJson(serialized, create))).toEqual(serialized)
  })

  it('round-trips past the storage growth boundary', () => {
    const count = 40
    const set = create(Array.from({ length: count }, (_, index) => index))

    for (let value = 1; value < count; value += 1) {
      set.unite(value - 1, value)
    }

    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(set), create)

    expect(restored.size).toBe(count)
    expect(restored.setCount).toBe(1)
    expect(restored.areConnected(0, count - 1)).toBe(true)
    expect([...restored.elements()]).toEqual([...set.elements()])
  })
})

describe('serialization determinism', () => {
  it('produces deep-equal output for the same partition reached differently', () => {
    const left = objectDisjointSet(['a', 'b', 'c', 'd'])
    left.unite('a', 'c')
    left.unite('b', 'd')

    const right = structOfArraysDisjointSet(['a', 'b', 'c', 'd'])
    // A different implementation, merge order, and merge direction, all landing
    // on the same partition of the same element order.
    right.unite('d', 'b')
    right.unite('c', 'a')

    expect(serializedPartition(left)).toEqual(serializedPartition(right))
    expect(serializeDisjointSetJson(left).kind).toBe('object')
    expect(serializeDisjointSetJson(right).kind).toBe('struct-of-arrays')
    expect(serializeDisjointSetJson(left).labels).toEqual([0, 1, 0, 1])
  })

  it('distinguishes different partitions of the same elements', () => {
    const left = objectDisjointSet(['a', 'b'])
    const right = objectDisjointSet(['a', 'b'])
    right.unite('a', 'b')

    expect(serializeDisjointSetJson(left)).not.toEqual(serializeDisjointSetJson(right))
  })
})

describe('cross-implementation restore', () => {
  it('restores one serialized value into either implementation', () => {
    const source = objectDisjointSet(['a', 'b', 'c', 'd'])
    source.unite('a', 'b')
    source.unite('c', 'd')

    const serialized = serializeDisjointSetJson(source)
    const intoObject = deserializeDisjointSetJson(serialized, objectDisjointSet)
    const intoSoA = deserializeDisjointSetJson(serialized, structOfArraysDisjointSet)

    expect(partitionSignature(intoObject)).toBe(partitionSignature(source))
    expect(partitionSignature(intoSoA)).toBe(partitionSignature(source))
    expect(intoSoA.setCount).toBe(intoObject.setCount)
    expect(serializedPartition(intoSoA)).toEqual(serializedPartition(intoObject))
  })

  it('carries a value serialized from the SoA layout into the object layout', () => {
    const source = structOfArraysDisjointSet([1, 2, 3, 4, 5])
    source.unite(1, 5)
    source.unite(2, 3)

    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(source), objectDisjointSet)

    expect(restored.setCount).toBe(source.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('carries a value serialized from the object layout into the SoA layout', () => {
    const source = objectDisjointSet([1, 2, 3, 4, 5])
    source.unite(1, 5)
    source.unite(2, 3)

    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(source), structOfArraysDisjointSet)

    expect(restored.setCount).toBe(source.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('restores the serialized implementation by default', () => {
    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(structOfArraysDisjointSet(['a', 'b'])))

    expect(restored.kind).toBe('struct-of-arrays')
    expect(restored.size).toBe(2)
    expect(restored.setCount).toBe(2)
    expect([...restored.elements()]).toEqual(['a', 'b'])
  })

  it('round-trips the indexed implementation by default', () => {
    const source = indexedDisjointSet(5)
    source.unite(0, 4)
    source.unite(1, 3)

    const serialized = serializeDisjointSetJson(source)
    const restored = deserializeDisjointSetJson(serialized)

    expect(serialized).toEqual({
      schemaVersion: 1,
      kind: 'indexed',
      elements: [0, 1, 2, 3, 4],
      labels: [0, 1, 2, 1, 0],
    })
    expect(restored.kind).toBe('indexed')
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('converts an indexed structure through an explicit generic factory', () => {
    const source = indexedDisjointSet(4)
    source.unite(0, 3)

    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(source), structOfArraysDisjointSet)

    expect(restored.kind).toBe('struct-of-arrays')
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })
})

describe('transport safety', () => {
  it('survives JSON round-tripping', () => {
    const set = objectDisjointSet(['a', 'b', 'c', 'd'])
    set.unite('a', 'c')

    const serialized = serializeDisjointSetJson(set)
    const parsed = throughJson(serialized)
    const restored = deserializeDisjointSetJson(parsed)

    expect(parsed).toEqual(serialized)
    expect(restored.size).toBe(set.size)
    expect(restored.setCount).toBe(set.setCount)
    expect([...restored.elements()]).toEqual([...set.elements()])
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('survives JSON round-tripping for object elements', () => {
    const set = objectDisjointSet([{ id: 1 }, { id: 2 }, { id: 3 }])
    const [first, second] = [...set.elements()]
    set.unite(first, second)

    const restored = deserializeDisjointSetJson(throughJson(serializeDisjointSetJson(set)))

    expect(restored.size).toBe(3)
    expect(restored.setCount).toBe(2)
    // Object elements survive as fresh, structurally equal values, so the
    // restored structure holds copies rather than the original references.
    expect(restored.has(first)).toBe(false)
    expect([...restored.elements()]).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }])
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('survives structuredClone', () => {
    const set = objectDisjointSet([1, 2, 3])
    set.unite(2, 3)

    const serialized = serializeDisjointSetJson(set)
    const cloned = structuredClone(serialized)
    const restored = deserializeDisjointSetJson(cloned)

    expect(cloned).toEqual(serialized)
    expect(restored.setCount).toBe(set.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('keeps the canonical projection key order', () => {
    const serialized = serializeDisjointSetJson(objectDisjointSet(['a']))

    expect(Object.keys(serialized)).toEqual(['schemaVersion', 'kind', 'elements', 'labels'])
  })
})

describe('deserializeDisjointSetJson validation', () => {
  it('rejects missing and unsupported schema versions', () => {
    for (const schemaVersion of [undefined, 0, 2, '1']) {
      const error = captureError(() =>
        deserializeDisjointSetJson({ schemaVersion, kind: 'object', elements: [], labels: [] }),
      )

      expect(error).toBeInstanceOf(DisjointSetParseError)
      expect(error).toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    }
  })

  it.each(['schemaVersion', 'kind'] as const)('keeps control of errors for an unstringifiable %s', (field) => {
    const hostile = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }
    const payload = { schemaVersion: 1, kind: 'object', elements: [], labels: [], [field]: hostile }
    const error = captureError(() => deserializeDisjointSetJson(payload))

    expect(error).toBeInstanceOf(DisjointSetParseError)
    expect(error).toMatchObject({
      code: field === 'schemaVersion' ? 'UNSUPPORTED_SCHEMA_VERSION' : 'UNKNOWN_KIND',
      message: expect.stringContaining('[unstringifiable]'),
    })
  })

  it('keeps the static element type of a typed serialized value', () => {
    const restored = deserializeDisjointSetJson(serializeDisjointSetJson(objectDisjointSet(['a', 'b'])))

    expectTypeOf(restored).toEqualTypeOf<GrowableDisjointSet<string>>()
  })

  it('returns unknown elements for untyped input', () => {
    const decoded: unknown = JSON.parse('{"schemaVersion":1,"kind":"object","elements":[1,2],"labels":[0,0]}')
    const restored = deserializeDisjointSetJson(decoded)

    expectTypeOf(restored).toEqualTypeOf<DeserializedDisjointSet<unknown>>()
    expect([...restored.elements()]).toEqual([1, 2])
  })

  it('returns typed elements after validating untyped input', () => {
    const decoded: unknown = JSON.parse(
      '{"schemaVersion":1,"kind":"struct-of-arrays","elements":[1,2,3],"labels":[0,0,1]}',
    )
    const restored = deserializeDisjointSetJson(decoded, { isElement: isNumber })

    expectTypeOf(restored).toEqualTypeOf<DeserializedDisjointSet<number>>()
    expect(restored.kind).toBe('struct-of-arrays')
    expect(restored.areConnected(1, 2)).toBe(true)
    expect(restored.areConnected(1, 3)).toBe(false)
  })

  it('rejects an element that fails runtime validation', () => {
    const decoded: unknown = { schemaVersion: 1, kind: 'object', elements: [1, '2'], labels: [0, 0] }

    expect(() => deserializeDisjointSetJson(decoded, { isElement: isNumber })).toThrow(
      'Serialized element at index 1 failed validation',
    )
  })

  it('rejects malformed outer data', () => {
    expect(() => deserializeDisjointSetJson(null)).toThrow('must be an object')
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: 'not-an-array', labels: [] }),
    ).toThrow('must carry an elements array')
    expect(() => deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: [], labels: ['0'] })).toThrow(
      'must carry a numeric labels array',
    )
  })

  it('throws when elements outnumber labels', () => {
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: ['a', 'b'], labels: [0] }),
    ).toThrow(LENGTH_MISMATCH)
  })

  it('reports both counts in the length mismatch message', () => {
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: ['a', 'b'], labels: [0] }),
    ).toThrow(/element count 2 and label count 1/)
  })

  it('throws when labels outnumber elements', () => {
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: ['a'], labels: [0, 0] }),
    ).toThrow(LENGTH_MISMATCH)
  })

  it('throws for a length mismatch whichever implementation is requested', () => {
    expect(() =>
      deserializeDisjointSetJson(
        { schemaVersion: 1, kind: 'object', elements: ['a', 'b'], labels: [] },
        structOfArraysDisjointSet,
      ),
    ).toThrow(LENGTH_MISMATCH)
  })

  it('throws when elements contain a duplicate', () => {
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: ['a', 'a'], labels: [0, 0] }),
    ).toThrow(DUPLICATE)
    expect(() =>
      deserializeDisjointSetJson(
        { schemaVersion: 1, kind: 'struct-of-arrays', elements: ['a', 'a'], labels: [0, 1] },
        structOfArraysDisjointSet,
      ),
    ).toThrow(DUPLICATE)
  })

  it('rejects a duplicate under SameValueZero, not reference equality', () => {
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: [0, -0], labels: [0, 1] }),
    ).toThrow(DUPLICATE)
    expect(() =>
      deserializeDisjointSetJson({
        schemaVersion: 1,
        kind: 'struct-of-arrays',
        elements: [Number.NaN, Number.NaN],
        labels: [0, 1],
      }),
    ).toThrow(DUPLICATE)
  })

  it('accepts an empty serialized value', () => {
    const restored = deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: [], labels: [] })

    expect(restored.size).toBe(0)
    expect(restored.setCount).toBe(0)
  })

  it('treats labels as opaque group tokens', () => {
    const restored = deserializeDisjointSetJson({
      schemaVersion: 1,
      kind: 'object',
      elements: ['a', 'b', 'c', 'd'],
      labels: [7, 7, -3, 1.5],
    })

    expect(restored.setCount).toBe(3)
    expect(restored.areConnected('a', 'b')).toBe(true)
    expect(restored.areConnected('a', 'c')).toBe(false)
    expect(restored.areConnected('c', 'd')).toBe(false)
  })

  it('rejects an unknown serialized implementation', () => {
    expect(() => deserializeDisjointSetJson({ schemaVersion: 1, kind: 'custom', elements: [], labels: [] })).toThrow(
      'Unknown disjoint-set kind: custom',
    )
  })

  it('rejects a non-dense indexed element range', () => {
    expect(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'indexed', elements: [0, 2], labels: [0, 1] }),
    ).toThrow('invalid element at index 1')
  })

  it('rejects a malformed payload with a DisjointSetParseError carrying a machine-readable code', () => {
    const error = captureError(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'custom', elements: [], labels: [] }),
    )

    expect(error).toBeInstanceOf(DisjointSetParseError)
    expect(error).toMatchObject({
      _tag: 'ParseError',
      packageName: '@knotkit/disjoint-set',
      code: 'UNKNOWN_KIND',
    })
  })

  it('rejects a duplicate element with a DisjointSetInvalidInputError carrying a machine-readable code', () => {
    const error = captureError(() =>
      deserializeDisjointSetJson({ schemaVersion: 1, kind: 'object', elements: ['a', 'a'], labels: [0, 0] }),
    )

    expect(error).toBeInstanceOf(DisjointSetInvalidInputError)
    expect(error).toMatchObject({
      _tag: 'InvalidInputError',
      packageName: '@knotkit/disjoint-set',
      code: 'ELEMENT_ALREADY_REGISTERED',
    })
  })
})
