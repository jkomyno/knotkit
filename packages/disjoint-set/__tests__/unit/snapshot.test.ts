import { type DisjointSet, disjointSet, disjointSetSoA, fromSnapshot, toSnapshot } from 'src'
import { factories, throughJson } from './helpers/harness'
import { canonicalPartition } from './helpers/model'

const DUPLICATE = 'Element is already part of the disjoint set'
const LENGTH_MISMATCH = 'Snapshot must carry one label per element'

/**
 * A view of the partition that ignores which member represents each set and in
 * which order the groups came out, so two structures with the same membership
 * compare equal.
 */
const partitionSignature = <T>(set: DisjointSet<T>): string => canonicalPartition(set.getSets().values())

describe.each(factories)('snapshots of %s', (_name, create) => {
  it('round-trips size, setCount, element order, and connectivity', () => {
    const set = create(['a', 'b', 'c', 'd', 'e'])
    set.unite('a', 'c')
    set.unite('c', 'e')
    set.unite('b', 'd')

    const elements = [...set.elements()]
    const restored = fromSnapshot(toSnapshot(set), create)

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

    const restored = fromSnapshot(toSnapshot(set), create)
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
    const snapshot = toSnapshot(create<string>())

    expect(snapshot).toEqual({ elements: [], labels: [] })

    const restored = fromSnapshot(snapshot, create)

    expect(restored.size).toBe(0)
    expect(restored.setCount).toBe(0)
    expect([...restored.elements()]).toEqual([])
    expect(restored.getSets()).toEqual(new Map())
  })

  it('round-trips a single element', () => {
    const snapshot = toSnapshot(create(['only']))

    expect(snapshot).toEqual({ elements: ['only'], labels: [0] })

    const restored = fromSnapshot(snapshot, create)

    expect(restored.size).toBe(1)
    expect(restored.setCount).toBe(1)
    expect(restored.find('only')).toBe('only')
  })

  it('assigns labels from 0 in order of first appearance', () => {
    const set = create(['a', 'b', 'c', 'd'])
    set.unite('a', 'c')
    set.unite('b', 'd')

    expect(toSnapshot(set)).toEqual({ elements: ['a', 'b', 'c', 'd'], labels: [0, 1, 0, 1] })
  })

  it('labels every element of a fully merged structure 0', () => {
    const set = create(['a', 'b', 'c'])
    set.unite('a', 'b')
    set.unite('b', 'c')

    expect(toSnapshot(set)).toEqual({ elements: ['a', 'b', 'c'], labels: [0, 0, 0] })
  })

  it('labels singletons in insertion order', () => {
    expect(toSnapshot(create(['a', 'b', 'c']))).toEqual({ elements: ['a', 'b', 'c'], labels: [0, 1, 2] })
  })

  it('captures a snapshot that later mutations do not change', () => {
    const set = create(['a', 'b', 'c'])
    const snapshot = toSnapshot(set)

    set.unite('a', 'b')
    set.add('d')
    set.unite('c', 'd')

    expect(snapshot).toEqual({ elements: ['a', 'b', 'c'], labels: [0, 1, 2] })
  })

  it('restores a structure independent of its source', () => {
    const set = create(['a', 'b', 'c'])
    const restored = fromSnapshot(toSnapshot(set), create)

    set.unite('a', 'b')

    expect(restored.areConnected('a', 'b')).toBe(false)
    expect(restored.setCount).toBe(3)

    restored.add('d')
    restored.unite('c', 'd')

    expect(set.has('d')).toBe(false)
    expect(set.size).toBe(3)
    expect(set.setCount).toBe(2)
  })

  it('re-snapshots a restored structure identically', () => {
    const set = create(['a', 'b', 'c', 'd'])
    set.unite('b', 'd')

    const snapshot = toSnapshot(set)

    expect(toSnapshot(fromSnapshot(snapshot, create))).toEqual(snapshot)
  })

  it('round-trips past the storage growth boundary', () => {
    const count = 40
    const set = create(Array.from({ length: count }, (_, index) => index))

    for (let value = 1; value < count; value += 1) {
      set.unite(value - 1, value)
    }

    const restored = fromSnapshot(toSnapshot(set), create)

    expect(restored.size).toBe(count)
    expect(restored.setCount).toBe(1)
    expect(restored.areConnected(0, count - 1)).toBe(true)
    expect([...restored.elements()]).toEqual([...set.elements()])
  })
})

describe('snapshot determinism', () => {
  it('produces deep-equal snapshots for the same partition reached differently', () => {
    const left = disjointSet(['a', 'b', 'c', 'd'])
    left.unite('a', 'c')
    left.unite('b', 'd')

    const right = disjointSetSoA(['a', 'b', 'c', 'd'])
    // A different implementation, merge order, and merge direction, all landing
    // on the same partition of the same element order.
    right.unite('d', 'b')
    right.unite('c', 'a')

    expect(toSnapshot(left)).toEqual(toSnapshot(right))
    expect(toSnapshot(left).labels).toEqual([0, 1, 0, 1])
  })

  it('repeats the same snapshot for an unchanged structure', () => {
    const set = disjointSet([1, 2, 3, 4])
    set.unite(1, 4)

    expect(toSnapshot(set)).toEqual(toSnapshot(set))
  })

  it('distinguishes different partitions of the same elements', () => {
    const left = disjointSet(['a', 'b'])
    const right = disjointSet(['a', 'b'])
    right.unite('a', 'b')

    expect(toSnapshot(left)).not.toEqual(toSnapshot(right))
  })
})

describe('cross-implementation restore', () => {
  it('restores one snapshot into either implementation', () => {
    const source = disjointSet(['a', 'b', 'c', 'd'])
    source.unite('a', 'b')
    source.unite('c', 'd')

    const snapshot = toSnapshot(source)
    const intoObject = fromSnapshot(snapshot, disjointSet)
    const intoSoA = fromSnapshot(snapshot, disjointSetSoA)

    expect(partitionSignature(intoObject)).toBe(partitionSignature(source))
    expect(partitionSignature(intoSoA)).toBe(partitionSignature(source))
    expect(intoSoA.setCount).toBe(intoObject.setCount)
    expect(toSnapshot(intoSoA)).toEqual(toSnapshot(intoObject))
  })

  it('carries a snapshot taken from the SoA layout into the object layout', () => {
    const source = disjointSetSoA([1, 2, 3, 4, 5])
    source.unite(1, 5)
    source.unite(2, 3)

    const restored = fromSnapshot(toSnapshot(source), disjointSet)

    expect(restored.setCount).toBe(source.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('carries a snapshot taken from the object layout into the SoA layout', () => {
    const source = disjointSet([1, 2, 3, 4, 5])
    source.unite(1, 5)
    source.unite(2, 3)

    const restored = fromSnapshot(toSnapshot(source), disjointSetSoA)

    expect(restored.setCount).toBe(source.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(source))
  })

  it('defaults to disjointSet', () => {
    const restored = fromSnapshot(toSnapshot(disjointSetSoA(['a', 'b'])))

    expect(restored.size).toBe(2)
    expect(restored.setCount).toBe(2)
    expect([...restored.elements()]).toEqual(['a', 'b'])
  })
})

describe('snapshot serializability', () => {
  it('survives JSON round-tripping', () => {
    const set = disjointSet(['a', 'b', 'c', 'd'])
    set.unite('a', 'c')

    const snapshot = toSnapshot(set)
    const parsed = throughJson(snapshot)
    const restored = fromSnapshot(parsed)

    expect(parsed).toEqual(snapshot)
    expect(restored.size).toBe(set.size)
    expect(restored.setCount).toBe(set.setCount)
    expect([...restored.elements()]).toEqual([...set.elements()])
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })

  it('survives JSON round-tripping for object elements', () => {
    const set = disjointSet([{ id: 1 }, { id: 2 }, { id: 3 }])
    const [first, second] = [...set.elements()]
    set.unite(first, second)

    const restored = fromSnapshot(throughJson(toSnapshot(set)))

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

    const snapshot = toSnapshot(set)
    const cloned = structuredClone(snapshot)
    const restored = fromSnapshot(cloned)

    expect(cloned).toEqual(snapshot)
    expect(restored.setCount).toBe(set.setCount)
    expect(partitionSignature(restored)).toBe(partitionSignature(set))
  })
})

describe('fromSnapshot validation', () => {
  it('throws when elements outnumber labels', () => {
    expect(() => fromSnapshot({ elements: ['a', 'b'], labels: [0] })).toThrow(LENGTH_MISMATCH)
  })

  it('reports both counts in the length mismatch message', () => {
    expect(() => fromSnapshot({ elements: ['a', 'b'], labels: [0] })).toThrow(/element count 2 and label count 1/)
  })

  it('throws when labels outnumber elements', () => {
    expect(() => fromSnapshot({ elements: ['a'], labels: [0, 0] })).toThrow(LENGTH_MISMATCH)
  })

  it('throws for a length mismatch whichever implementation is requested', () => {
    expect(() => fromSnapshot({ elements: ['a', 'b'], labels: [] }, disjointSetSoA)).toThrow(LENGTH_MISMATCH)
  })

  it('throws when elements contain a duplicate', () => {
    expect(() => fromSnapshot({ elements: ['a', 'a'], labels: [0, 0] })).toThrow(DUPLICATE)
    expect(() => fromSnapshot({ elements: ['a', 'a'], labels: [0, 1] }, disjointSetSoA)).toThrow(DUPLICATE)
  })

  it('rejects a duplicate under SameValueZero, not reference equality', () => {
    expect(() => fromSnapshot({ elements: [0, -0], labels: [0, 1] })).toThrow(DUPLICATE)
    expect(() => fromSnapshot({ elements: [Number.NaN, Number.NaN], labels: [0, 1] })).toThrow(DUPLICATE)
  })

  it('accepts an empty snapshot', () => {
    const restored = fromSnapshot({ elements: [], labels: [] })

    expect(restored.size).toBe(0)
    expect(restored.setCount).toBe(0)
  })

  it('treats labels as opaque group tokens', () => {
    const restored = fromSnapshot({ elements: ['a', 'b', 'c', 'd'], labels: [7, 7, -3, 1.5] })

    expect(restored.setCount).toBe(3)
    expect(restored.areConnected('a', 'b')).toBe(true)
    expect(restored.areConnected('a', 'c')).toBe(false)
    expect(restored.areConnected('c', 'd')).toBe(false)
  })
})
