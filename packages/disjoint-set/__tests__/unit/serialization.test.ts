import { type DisjointSet, disjointSet, disjointSetSoA, deserialize, serialize } from 'src'
import { factories, throughJson } from './helpers/harness'
import { canonicalPartition } from './helpers/model'

const DUPLICATE = 'Element is already part of the disjoint set'
const LENGTH_MISMATCH = 'A serialized disjoint set must carry one label per element'

/**
 * A view of the partition that ignores which member represents each set and in
 * which order the groups came out, so two structures with the same membership
 * compare equal.
 */
const partitionSignature = <T>(set: DisjointSet<T>): string => canonicalPartition(set.getSets().values())

describe.each(factories)('serialization of %s', (_name, create) => {
  it('round-trips size, setCount, element order, and connectivity', () => {
    const set = create(['a', 'b', 'c', 'd', 'e'])
    set.unite('a', 'c')
    set.unite('c', 'e')
    set.unite('b', 'd')

    const elements = [...set.elements()]
    const restored = deserialize(serialize(set), create)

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

    const restored = deserialize(serialize(set), create)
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
    const serialized = serialize(create<string>())

    expect(serialized).toEqual({ elements: [], labels: [] })

    const restored = deserialize(serialized, create)

    expect(restored.size).toBe(0)
    expect(restored.setCount).toBe(0)
    expect([...restored.elements()]).toEqual([])
    expect(restored.getSets()).toEqual(new Map())
  })

  it('round-trips a single element', () => {
    const serialized = serialize(create(['only']))

    expect(serialized).toEqual({ elements: ['only'], labels: [0] })

    const restored = deserialize(serialized, create)

    expect(restored.size).toBe(1)
    expect(restored.setCount).toBe(1)
    expect(restored.find('only')).toBe('only')
  })

  it('assigns labels from 0 in order of first appearance', () => {
    const set = create(['a', 'b', 'c', 'd'])
    set.unite('a', 'c')
    set.unite('b', 'd')

    expect(serialize(set)).toEqual({ elements: ['a', 'b', 'c', 'd'], labels: [0, 1, 0, 1] })
  })

  it('labels every element of a fully merged structure 0', () => {
    const set = create(['a', 'b', 'c'])
    set.unite('a', 'b')
    set.unite('b', 'c')

    expect(serialize(set)).toEqual({ elements: ['a', 'b', 'c'], labels: [0, 0, 0] })
  })

  it('labels singletons in insertion order', () => {
    expect(serialize(create(['a', 'b', 'c']))).toEqual({ elements: ['a', 'b', 'c'], labels: [0, 1, 2] })
  })

  it('captures a value that later mutations do not change', () => {
    const set = create(['a', 'b', 'c'])
    const serialized = serialize(set)

    set.unite('a', 'b')
    set.add('d')
    set.unite('c', 'd')

    expect(serialized).toEqual({ elements: ['a', 'b', 'c'], labels: [0, 1, 2] })
  })

  it('restores a structure independent of its source', () => {
    const set = create(['a', 'b', 'c'])
    const restored = deserialize(serialize(set), create)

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

    const serialized = serialize(set)

    expect(serialize(deserialize(serialized, create))).toEqual(serialized)
  })

  it('round-trips past the storage growth boundary', () => {
    const count = 40
    const set = create(Array.from({ length: count }, (_, index) => index))

    for (let value = 1; value < count; value += 1) {
      set.unite(value - 1, value)
    }

    const restored = deserialize(serialize(set), create)

    expect(restored.size).toBe(count)
    expect(restored.setCount).toBe(1)
    expect(restored.areConnected(0, count - 1)).toBe(true)
    expect([...restored.elements()]).toEqual([...set.elements()])
  })
})

describe('serialization determinism', () => {
  it('produces deep-equal output for the same partition reached differently', () => {
    const left = disjointSet(['a', 'b', 'c', 'd'])
    left.unite('a', 'c')
    left.unite('b', 'd')

    const right = disjointSetSoA(['a', 'b', 'c', 'd'])
    // A different implementation, merge order, and merge direction, all landing
    // on the same partition of the same element order.
    right.unite('d', 'b')
    right.unite('c', 'a')

    expect(serialize(left)).toEqual(serialize(right))
    expect(serialize(left).labels).toEqual([0, 1, 0, 1])
  })

  it('repeats the same output for an unchanged structure', () => {
    const set = disjointSet([1, 2, 3, 4])
    set.unite(1, 4)

    expect(serialize(set)).toEqual(serialize(set))
  })

  it('distinguishes different partitions of the same elements', () => {
    const left = disjointSet(['a', 'b'])
    const right = disjointSet(['a', 'b'])
    right.unite('a', 'b')

    expect(serialize(left)).not.toEqual(serialize(right))
  })
})

describe('cross-implementation restore', () => {
  it('restores one serialized value into either implementation', () => {
    const source = disjointSet(['a', 'b', 'c', 'd'])
    source.unite('a', 'b')
    source.unite('c', 'd')

    const serialized = serialize(source)
    const intoObject = deserialize(serialized, disjointSet)
    const intoSoA = deserialize(serialized, disjointSetSoA)

    expect(partitionSignature(intoObject)).toBe(partitionSignature(source))
    expect(partitionSignature(intoSoA)).toBe(partitionSignature(source))
    expect(intoSoA.setCount).toBe(intoObject.setCount)
    expect(serialize(intoSoA)).toEqual(serialize(intoObject))
  })

  it('carries a value serialized from the SoA layout into the object layout', () => {
    const source = disjointSetSoA([1, 2, 3, 4, 5])
    source.unite(1, 5)
    source.unite(2, 3)

    const restored = deserialize(serialize(source), disjointSet)

    expect(restored.setCount).toBe(source.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('carries a value serialized from the object layout into the SoA layout', () => {
    const source = disjointSet([1, 2, 3, 4, 5])
    source.unite(1, 5)
    source.unite(2, 3)

    const restored = deserialize(serialize(source), disjointSetSoA)

    expect(restored.setCount).toBe(source.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('defaults to disjointSet', () => {
    const restored = deserialize(serialize(disjointSetSoA(['a', 'b'])))

    expect(restored.size).toBe(2)
    expect(restored.setCount).toBe(2)
    expect([...restored.elements()]).toEqual(['a', 'b'])
  })
})

describe('transport safety', () => {
  it('survives JSON round-tripping', () => {
    const set = disjointSet(['a', 'b', 'c', 'd'])
    set.unite('a', 'c')

    const serialized = serialize(set)
    const parsed = throughJson(serialized)
    const restored = deserialize(parsed)

    expect(parsed).toEqual(serialized)
    expect(restored.size).toBe(set.size)
    expect(restored.setCount).toBe(set.setCount)
    expect([...restored.elements()]).toEqual([...set.elements()])
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('survives JSON round-tripping for object elements', () => {
    const set = disjointSet([{ id: 1 }, { id: 2 }, { id: 3 }])
    const [first, second] = [...set.elements()]
    set.unite(first, second)

    const restored = deserialize(throughJson(serialize(set)))

    expect(restored.size).toBe(3)
    expect(restored.setCount).toBe(2)
    // Object elements survive as fresh, structurally equal values, so the
    // restored structure holds copies rather than the original references.
    expect(restored.has(first)).toBe(false)
    expect([...restored.elements()]).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }])
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('survives structuredClone', () => {
    const set = disjointSet([1, 2, 3])
    set.unite(2, 3)

    const serialized = serialize(set)
    const cloned = structuredClone(serialized)
    const restored = deserialize(cloned)

    expect(cloned).toEqual(serialized)
    expect(restored.setCount).toBe(set.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })
})

describe('deserialize validation', () => {
  it('throws when elements outnumber labels', () => {
    expect(() => deserialize({ elements: ['a', 'b'], labels: [0] })).toThrow(LENGTH_MISMATCH)
  })

  it('reports both counts in the length mismatch message', () => {
    expect(() => deserialize({ elements: ['a', 'b'], labels: [0] })).toThrow(/element count 2 and label count 1/)
  })

  it('throws when labels outnumber elements', () => {
    expect(() => deserialize({ elements: ['a'], labels: [0, 0] })).toThrow(LENGTH_MISMATCH)
  })

  it('throws for a length mismatch whichever implementation is requested', () => {
    expect(() => deserialize({ elements: ['a', 'b'], labels: [] }, disjointSetSoA)).toThrow(LENGTH_MISMATCH)
  })

  it('throws when elements contain a duplicate', () => {
    expect(() => deserialize({ elements: ['a', 'a'], labels: [0, 0] })).toThrow(DUPLICATE)
    expect(() => deserialize({ elements: ['a', 'a'], labels: [0, 1] }, disjointSetSoA)).toThrow(DUPLICATE)
  })

  it('rejects a duplicate under SameValueZero, not reference equality', () => {
    expect(() => deserialize({ elements: [0, -0], labels: [0, 1] })).toThrow(DUPLICATE)
    expect(() => deserialize({ elements: [Number.NaN, Number.NaN], labels: [0, 1] })).toThrow(DUPLICATE)
  })

  it('accepts an empty serialized value', () => {
    const restored = deserialize({ elements: [], labels: [] })

    expect(restored.size).toBe(0)
    expect(restored.setCount).toBe(0)
  })

  it('treats labels as opaque group tokens', () => {
    const restored = deserialize({ elements: ['a', 'b', 'c', 'd'], labels: [7, 7, -3, 1.5] })

    expect(restored.setCount).toBe(3)
    expect(restored.areConnected('a', 'b')).toBe(true)
    expect(restored.areConnected('a', 'c')).toBe(false)
    expect(restored.areConnected('c', 'd')).toBe(false)
  })
})
