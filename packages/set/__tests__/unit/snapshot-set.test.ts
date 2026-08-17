import { snapshotSet } from 'src'

describe('add', () => {
  it('returns true on the first insertion and false on a repeat', () => {
    const set = snapshotSet<string>()

    expect(set.add('a')).toBe(true)
    expect(set.add('a')).toBe(false)
    expect(set.size).toBe(1)
  })
})

describe('remove', () => {
  it('returns true on the first removal and false on a repeat', () => {
    const set = snapshotSet(['a'])

    expect(set.remove('a')).toBe(true)
    expect(set.remove('a')).toBe(false)
    expect(set.size).toBe(0)
  })

  it('returns false and leaves size unchanged for an absent value', () => {
    const set = snapshotSet<string>()

    expect(set.remove('z')).toBe(false)
    expect(set.size).toBe(0)
  })
})

describe('has', () => {
  it('reflects add and remove', () => {
    const set = snapshotSet<string>()

    expect(set.has('a')).toBe(false)

    set.add('a')
    expect(set.has('a')).toBe(true)

    set.remove('a')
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
  it('covers AE6: yields values in first-registration order, not Set reinsertion order', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    set.add('c')
    set.remove('b')
    set.add('b')

    expect([...set.values()]).toEqual(['a', 'b', 'c'])
  })

  it('skips values that were removed and not re-added', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    set.remove('a')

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
