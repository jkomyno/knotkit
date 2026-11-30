import { describe, expect, it } from 'bun:test'
import { SnapshotSetInvalidInputError, snapshotSet } from '../../src'
import { captureError } from './helpers/harness'

describe('add', () => {
  it('returns true on the first insertion and false on a repeat', () => {
    const set = snapshotSet<string>()

    expect(set.add('a')).toBe(true)
    expect(set.add('a')).toBe(false)
    expect(set.size).toBe(1)
  })
})

describe('delete', () => {
  it('returns true on the first removal and false on a repeat', () => {
    const set = snapshotSet(['a'])

    expect(set.delete('a')).toBe(true)
    expect(set.delete('a')).toBe(false)
    expect(set.size).toBe(0)
  })

  it('returns false and leaves size unchanged for an absent value', () => {
    const set = snapshotSet<string>()

    expect(set.delete('z')).toBe(false)
    expect(set.size).toBe(0)
  })
})

describe('has', () => {
  it('reflects add and delete', () => {
    const set = snapshotSet<string>()

    expect(set.has('a')).toBe(false)

    set.add('a')
    expect(set.has('a')).toBe(true)

    set.delete('a')
    expect(set.has('a')).toBe(false)
  })
})

describe('SameValueZero equality', () => {
  it('treats every NaN expression as the same value', () => {
    const set = snapshotSet<number>()

    set.add(Number.NaN)

    expect(set.has(0 / 0)).toBe(true)
  })

  it('treats 0 and -0 as the same value, reporting the value as inserted', () => {
    const set = snapshotSet<number>()

    set.add(-0)

    expect(set.has(0)).toBe(true)
    expect(Object.is([...set.values()][0], -0)).toBe(true)
  })

  it('compares object values by reference', () => {
    const left = { id: 1 }
    const right = { id: 1 }
    const set = snapshotSet([left, right])

    expect(set.size).toBe(2)
    expect(set.has({ id: 1 })).toBe(false)
  })
})

describe('values', () => {
  it('yields values in first-registration order, not Set reinsertion order', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    set.add('c')
    set.delete('b')
    set.add('b')

    expect([...set.values()]).toEqual(['a', 'b', 'c'])
  })

  it('skips values that were removed and not re-added', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    set.delete('a')

    expect([...set.values()]).toEqual(['b'])
  })

  it('covers only the values present when the call was made', () => {
    const set = snapshotSet(['a', 'b'])
    const seen: string[] = []

    for (const value of set.values()) {
      seen.push(value)
      set.add(`${value}-extra`)
    }

    expect(seen).toEqual(['a', 'b'])
    expect([...set.values()]).toEqual(['a', 'b', 'a-extra', 'b-extra'])
  })

  it('returns a fresh iterator on every call', () => {
    const set = snapshotSet(['a', 'b'])
    const first = set.values()

    first.next()

    expect([...set.values()]).toEqual(['a', 'b'])
    expect([...first]).toEqual(['b'])
  })

  it('is unaffected by a removal of an already-present value after the call was made', () => {
    const set = snapshotSet(['a', 'b'])
    const iterator = set.values()

    set.delete('a')

    expect([...iterator]).toEqual(['a', 'b'])
    expect([...set.values()]).toEqual(['b'])
  })
})

describe('construction', () => {
  it('pre-populates the same state as adding values one at a time', () => {
    const fromIterable = snapshotSet(['a', 'b', 'c'])
    const fromCalls = snapshotSet<string>()

    fromCalls.add('a')
    fromCalls.add('b')
    fromCalls.add('c')

    expect(fromIterable.size).toBe(fromCalls.size)
    expect([...fromIterable.values()]).toEqual([...fromCalls.values()])
  })

  it('treats a duplicate in the iterable as a silent no-op, not a throw', () => {
    expect(() => snapshotSet(['a', 'a', 'b'])).not.toThrow()

    const set = snapshotSet(['a', 'a', 'b'])

    expect(set.size).toBe(2)
    expect([...set.values()]).toEqual(['a', 'b'])
  })

  it('starts empty without arguments', () => {
    const set = snapshotSet<string>()

    expect(set.size).toBe(0)
    expect([...set.values()]).toEqual([])
  })
})

describe('kind', () => {
  it('reads version-chain', () => {
    expect(snapshotSet().kind).toBe('version-chain')
  })
})

describe('snapshot / hasAt / valuesAt', () => {
  it('a snapshot survives a later removal', () => {
    const set = snapshotSet<string>()

    set.add('a')
    const s1 = set.createSnapshot()

    set.delete('a')

    expect(set.has('a')).toBe(false)
    expect(set.hasAt(s1, 'a')).toBe(true)
  })

  it('snapshots either side of a no-op add yield the same values', () => {
    const set = snapshotSet<string>()

    set.add('a')
    const s1 = set.createSnapshot()

    set.add('a')
    const s2 = set.createSnapshot()

    expect([...set.valuesAt(s1)]).toEqual([...set.valuesAt(s2)])
  })

  it('a re-added value resolves per snapshot', () => {
    const set = snapshotSet<string>()

    set.add('a')
    const s1 = set.createSnapshot()

    set.delete('a')
    const s2 = set.createSnapshot()

    set.add('a')
    const s3 = set.createSnapshot()

    expect(set.hasAt(s1, 'a')).toBe(true)
    expect(set.hasAt(s2, 'a')).toBe(false)
    expect(set.hasAt(s3, 'a')).toBe(true)
  })

  it('an id strictly between two minted ids throws from hasAt and valuesAt', () => {
    const set = snapshotSet<string>()

    set.add('a')
    const s1 = set.createSnapshot()

    set.add('b')
    set.add('c')
    set.add('d')
    set.add('e')
    const s2 = set.createSnapshot()

    expect(s1).toBeLessThan(s2)

    const between = s1 + 1

    expect(between).toBeLessThan(s2)
    expect(() => set.hasAt(between, 'a')).toThrow(/was never returned by createSnapshot/)
    expect(() => set.valuesAt(between)).toThrow(/was never returned by createSnapshot/)
  })

  it('a negative id throws', () => {
    const set = snapshotSet<string>()

    set.createSnapshot()

    expect(() => set.hasAt(-1, 'a')).toThrow(/was never returned by createSnapshot/)
    expect(() => set.valuesAt(-1)).toThrow(/was never returned by createSnapshot/)
  })

  it('a non-integer id throws', () => {
    const set = snapshotSet<string>()

    set.createSnapshot()

    expect(() => set.hasAt(0.5, 'a')).toThrow(/was never returned by createSnapshot/)
    expect(() => set.valuesAt(0.5)).toThrow(/was never returned by createSnapshot/)
  })

  it('an id above the current version throws', () => {
    const set = snapshotSet<string>()
    const s1 = set.createSnapshot()

    expect(() => set.hasAt(s1 + 100, 'a')).toThrow(/was never returned by createSnapshot/)
    expect(() => set.valuesAt(s1 + 100)).toThrow(/was never returned by createSnapshot/)
  })

  it('throws a SnapshotSetInvalidInputError carrying a machine-readable code', () => {
    const set = snapshotSet<string>()
    const error = captureError(() => set.hasAt(999, 'a'))

    expect(error).toBeInstanceOf(SnapshotSetInvalidInputError)
    expect(error).toMatchObject({ _tag: 'InvalidInputError', code: 'SNAPSHOT_ID_NOT_MINTED' })
  })

  it('returns different ids for consecutive snapshots with no intervening mutation, agreeing on every value', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    const s1 = set.createSnapshot()
    const s2 = set.createSnapshot()

    expect(s1).not.toBe(s2)
    expect(set.hasAt(s1, 'a')).toBe(set.hasAt(s2, 'a'))
    expect(set.hasAt(s1, 'b')).toBe(set.hasAt(s2, 'b'))
    expect([...set.valuesAt(s1)]).toEqual([...set.valuesAt(s2)])
  })

  it('reports no values and no membership for a snapshot of an empty set', () => {
    const set = snapshotSet<string>()
    const s1 = set.createSnapshot()

    expect([...set.valuesAt(s1)]).toEqual([])
    expect(set.hasAt(s1, 'a')).toBe(false)
  })

  it('reports false for a value first added after the snapshot was minted', () => {
    const set = snapshotSet<string>()
    const s1 = set.createSnapshot()

    set.add('a')

    expect(set.hasAt(s1, 'a')).toBe(false)
  })

  it('yields values in first-registration order, excluding late registrations and early removals', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    set.delete('b')
    set.add('c')
    const s1 = set.createSnapshot()

    set.add('d')

    expect([...set.valuesAt(s1)]).toEqual(['a', 'c'])
  })

  it('includes a value registered immediately before the snapshot and excludes one registered immediately after', () => {
    const set = snapshotSet<string>()

    set.add('before')
    const s1 = set.createSnapshot()

    set.add('after')

    expect([...set.valuesAt(s1)]).toEqual(['before'])
  })

  it('is unaffected by mutations performed during iteration', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    const s1 = set.createSnapshot()
    const seen: string[] = []

    for (const value of set.valuesAt(s1)) {
      seen.push(value)
      set.add(`${value}-extra`)
      set.delete(value)
    }

    expect(seen).toEqual(['a', 'b'])
  })
})
