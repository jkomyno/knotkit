import { factories } from './helpers/harness'

const ABSENT = 'Element is not part of the disjoint set'
const DUPLICATE = 'Element is already part of the disjoint set'

function* generate<T>(values: readonly T[]): Generator<T> {
  for (const value of values) {
    yield value
  }
}

describe.each(factories)('%s', (_name, create) => {
  describe('construction', () => {
    it('puts every element of an array in its own singleton set', () => {
      const set = create(['a', 'b', 'c'])

      expect(set.size).toBe(3)
      expect(set.setCount).toBe(3)
      expect(set.getSets()).toEqual(
        new Map([
          ['a', ['a']],
          ['b', ['b']],
          ['c', ['c']],
        ]),
      )
    })

    it('accepts a Set', () => {
      const set = create(new Set(['a', 'b', 'c']))

      expect(set.size).toBe(3)
      expect(set.setCount).toBe(3)
      expect(['a', 'b', 'c'].every((element) => set.has(element))).toBe(true)
    })

    it('accepts a generator', () => {
      const set = create(generate([1, 2, 3, 4]))

      expect(set.size).toBe(4)
      expect(set.setCount).toBe(4)
      expect([1, 2, 3, 4].every((element) => set.has(element))).toBe(true)
    })

    it('starts empty without arguments', () => {
      const set = create<string>()

      expect(set.size).toBe(0)
      expect(set.setCount).toBe(0)
      expect(set.getSets()).toEqual(new Map())
    })

    it('starts empty for an empty iterable', () => {
      const set = create<string>([])

      expect(set.size).toBe(0)
      expect(set.setCount).toBe(0)
    })

    it('handles a single element set', () => {
      const set = create(['only'])

      expect(set.size).toBe(1)
      expect(set.setCount).toBe(1)
      expect(set.find('only')).toBe('only')
      expect(set.areConnected('only', 'only')).toBe(true)
      expect(set.unite('only', 'only')).toBe(false)
      expect(set.getSets()).toEqual(new Map([['only', ['only']]]))
    })
  })

  describe('has', () => {
    it('reports membership', () => {
      const set = create(['a', 'b'])

      expect(set.has('a')).toBe(true)
      expect(set.has('b')).toBe(true)
      expect(set.has('c')).toBe(false)
    })

    it('stays false on an empty set', () => {
      expect(create<string>().has('a')).toBe(false)
    })
  })

  describe('size and setCount', () => {
    it('starts setCount at the element count', () => {
      const set = create([1, 2, 3, 4, 5])

      expect(set.size).toBe(5)
      expect(set.setCount).toBe(5)
    })

    it('decrements setCount only when a merge joins distinct sets', () => {
      const set = create([1, 2, 3])

      set.unite(1, 2)
      expect(set.setCount).toBe(2)

      set.unite(2, 1)
      expect(set.setCount).toBe(2)

      set.unite(2, 3)
      expect(set.setCount).toBe(1)
    })

    it('never changes size on a merge', () => {
      const set = create([1, 2, 3])

      set.unite(1, 2)
      set.unite(2, 3)

      expect(set.size).toBe(3)
      expect(set.setCount).toBe(1)
    })
  })

  describe('add', () => {
    it('adds an element as a new singleton set', () => {
      const set = create(['a', 'b'])
      set.unite('a', 'b')

      set.add('c')

      expect(set.size).toBe(3)
      expect(set.setCount).toBe(2)
      expect(set.has('c')).toBe(true)
      expect(set.find('c')).toBe('c')
      expect(set.areConnected('a', 'c')).toBe(false)
    })

    it('grows an empty set', () => {
      const set = create<string>()

      set.add('a')

      expect(set.size).toBe(1)
      expect(set.setCount).toBe(1)
      expect(set.getSets()).toEqual(new Map([['a', ['a']]]))
    })

    it('throws on a duplicate element', () => {
      const set = create(['a'])

      expect(() => set.add('a')).toThrow(DUPLICATE)
      expect(set.size).toBe(1)
      expect(set.setCount).toBe(1)
    })

    it('throws on an element added twice through add', () => {
      const set = create<string>()
      set.add('a')

      expect(() => set.add('a')).toThrow(DUPLICATE)
    })
  })

  describe('unite', () => {
    it('returns true when it merges two distinct sets', () => {
      const set = create(['a', 'b'])

      expect(set.unite('a', 'b')).toBe(true)
      expect(set.areConnected('a', 'b')).toBe(true)
    })

    it('returns false when both elements are already connected', () => {
      const set = create(['a', 'b', 'c'])
      set.unite('a', 'b')
      set.unite('b', 'c')

      expect(set.unite('a', 'c')).toBe(false)
      expect(set.setCount).toBe(1)
    })

    it('is idempotent', () => {
      const set = create(['a', 'b'])

      expect(set.unite('a', 'b')).toBe(true)
      expect(set.unite('a', 'b')).toBe(false)
      expect(set.unite('b', 'a')).toBe(false)
      expect(set.setCount).toBe(1)
      expect(set.getSets().size).toBe(1)
    })

    it('treats a self union as a no-op', () => {
      const set = create(['a', 'b'])

      expect(set.unite('a', 'a')).toBe(false)
      expect(set.setCount).toBe(2)
      expect(set.areConnected('a', 'b')).toBe(false)
    })

    it('throws when the first element is absent', () => {
      const set = create(['a'])

      expect(() => set.unite('missing', 'a')).toThrow(ABSENT)
    })

    it('throws when the second element is absent', () => {
      const set = create(['a'])

      expect(() => set.unite('a', 'missing')).toThrow(ABSENT)
    })

    it('merges whole sets, not just the two elements', () => {
      const set = create([1, 2, 3, 4])
      set.unite(1, 2)
      set.unite(3, 4)

      expect(set.unite(2, 3)).toBe(true)
      expect(set.areConnected(1, 4)).toBe(true)
      expect(set.setCount).toBe(1)
    })
  })

  describe('areConnected', () => {
    it('is reflexive', () => {
      const set = create(['a', 'b'])

      expect(set.areConnected('a', 'a')).toBe(true)
      expect(set.areConnected('b', 'b')).toBe(true)
    })

    it('separates untouched elements', () => {
      const set = create(['a', 'b'])

      expect(set.areConnected('a', 'b')).toBe(false)
    })

    it('throws when either element is absent', () => {
      const set = create(['a'])

      expect(() => set.areConnected('missing', 'a')).toThrow(ABSENT)
      expect(() => set.areConnected('a', 'missing')).toThrow(ABSENT)
    })
  })

  describe('find', () => {
    it('returns the element itself for a singleton set', () => {
      const set = create(['a', 'b'])

      expect(set.find('a')).toBe('a')
      expect(set.find('b')).toBe('b')
    })

    it('returns a member of the set it represents', () => {
      const set = create(['a', 'b', 'c'])
      set.unite('a', 'b')
      set.unite('b', 'c')

      const representative = set.find('a')

      expect(set.has(representative)).toBe(true)
      expect(['a', 'b', 'c']).toContain(representative)
      expect(set.getSets().get(representative)).toContain(representative)
    })

    it('returns the same representative for every member of a set', () => {
      const set = create([1, 2, 3, 4])
      set.unite(1, 2)
      set.unite(3, 4)
      set.unite(2, 4)

      const representative = set.find(1)

      expect(set.find(2)).toBe(representative)
      expect(set.find(3)).toBe(representative)
      expect(set.find(4)).toBe(representative)
    })

    it('throws when the element is absent', () => {
      const set = create(['a'])

      expect(() => set.find('missing')).toThrow(ABSENT)
    })
  })

  describe('elements', () => {
    it('iterates the construction order', () => {
      const set = create(['c', 'a', 'b'])

      expect([...set.elements()]).toEqual(['c', 'a', 'b'])
    })

    it('yields nothing when empty', () => {
      expect([...create<string>().elements()]).toEqual([])
      expect([...create<string>([]).elements()]).toEqual([])
    })

    it('appends elements added later, in insertion order', () => {
      const set = create(['a'])

      set.add('b')
      set.add('c')

      expect([...set.elements()]).toEqual(['a', 'b', 'c'])
    })

    it('reflects elements added after an earlier call', () => {
      const set = create(['a'])
      const before = [...set.elements()]

      set.add('b')

      expect(before).toEqual(['a'])
      expect([...set.elements()]).toEqual(['a', 'b'])
    })

    it('yields exactly size elements', () => {
      const set = create([1, 2, 3])

      expect([...set.elements()]).toHaveLength(set.size)

      set.add(4)

      expect([...set.elements()]).toHaveLength(set.size)
    })

    it('keeps its order and content across merges', () => {
      const set = create([1, 2, 3, 4])
      const before = [...set.elements()]

      set.unite(3, 1)
      set.unite(4, 2)
      set.unite(1, 4)

      expect([...set.elements()]).toEqual(before)
      expect([...set.elements()]).toEqual([1, 2, 3, 4])
      expect(set.setCount).toBe(1)
    })

    it('returns a fresh iterator on every call', () => {
      const set = create([1, 2])
      const first = set.elements()

      first.next()

      expect([...set.elements()]).toEqual([1, 2])
      expect([...first]).toEqual([2])
    })

    it('drives a for-of loop', () => {
      const set = create([1, 2, 3])
      const seen: number[] = []

      for (const element of set.elements()) {
        seen.push(element)
      }

      expect(seen).toEqual([1, 2, 3])
    })

    it('covers only the elements present when the iterator was created', () => {
      const set = create([1, 2])
      const iterator = set.elements()

      iterator.next()
      set.add(3)

      expect([...iterator]).toEqual([2])
    })

    it('terminates when elements are added during iteration', () => {
      const set = create([1, 2])
      const seen: number[] = []

      for (const element of set.elements()) {
        seen.push(element)
        set.add(element + 10)
      }

      expect(seen).toEqual([1, 2])
      expect([...set.elements()]).toEqual([1, 2, 11, 12])
    })

    it('lists exactly the members reported by getSets', () => {
      const set = create([1, 2, 3, 4])
      set.unite(1, 3)

      const members = [...set.getSets().values()].flat()

      expect(members.toSorted()).toEqual([...set.elements()].toSorted())
    })
  })

  describe('getSets', () => {
    it('groups members under their representative in insertion order', () => {
      const set = create(['a', 'b', 'c', 'd'])
      set.unite('a', 'c')

      const sets = set.getSets()

      expect(sets.size).toBe(3)
      expect(sets.get(set.find('a'))).toEqual(['a', 'c'])
      expect(sets.get('b')).toEqual(['b'])
      expect(sets.get('d')).toEqual(['d'])
    })

    it('keys every group by a member that reports itself as the representative', () => {
      const set = create([1, 2, 3, 4])
      set.unite(1, 2)
      set.unite(3, 4)

      for (const [representative, members] of set.getSets()) {
        expect(members).toContain(representative)
        expect(members.every((member) => set.find(member) === representative)).toBe(true)
      }
    })

    it('returns a snapshot that a later merge does not change', () => {
      const set = create(['a', 'b', 'c'])
      const snapshot = set.getSets()

      set.unite('a', 'b')

      expect(snapshot).toEqual(
        new Map([
          ['a', ['a']],
          ['b', ['b']],
          ['c', ['c']],
        ]),
      )
      expect(set.getSets().size).toBe(2)
    })

    it('returns a snapshot that a later add does not change', () => {
      const set = create(['a'])
      const snapshot = set.getSets()

      set.add('b')

      expect(snapshot).toEqual(new Map([['a', ['a']]]))
      expect(set.getSets().size).toBe(2)
    })

    it('returns independent group arrays on each call', () => {
      const set = create(['a', 'b'])
      set.unite('a', 'b')

      const first = set.getSets().get(set.find('a'))
      const second = set.getSets().get(set.find('a'))

      expect(first).toEqual(second)
      expect(first).not.toBe(second)
    })
  })

  describe('SameValueZero equality', () => {
    it('treats NaN as an element equal to itself', () => {
      const set = create([Number.NaN, 1])

      expect(set.has(Number.NaN)).toBe(true)
      expect(set.areConnected(Number.NaN, Number.NaN)).toBe(true)
      expect(set.unite(Number.NaN, 1)).toBe(true)
      expect(set.find(Number.NaN)).toBe(set.find(1))
      expect(set.getSets().get(set.find(1))).toEqual([Number.NaN, 1])
    })

    it('rejects NaN as a duplicate element', () => {
      const set = create([Number.NaN])

      expect(set.size).toBe(1)
      expect(() => set.add(Number.NaN)).toThrow(DUPLICATE)
    })

    it('treats 0 and -0 as the same element', () => {
      const set = create([0, 1])

      expect(set.has(-0)).toBe(true)
      expect(set.size).toBe(2)
      expect(() => set.add(-0)).toThrow(DUPLICATE)
      expect(set.areConnected(0, -0)).toBe(true)
      expect(set.unite(-0, 1)).toBe(true)
      expect(set.areConnected(0, 1)).toBe(true)
    })

    it('treats -0 registered first as the same element as 0', () => {
      const set = create([-0])

      expect(set.has(0)).toBe(true)
      expect(set.size).toBe(1)
      expect(() => set.add(0)).toThrow(DUPLICATE)
    })

    it('reports a -0 element exactly as it was inserted', () => {
      const set = create([-0, 1])
      const sets = set.getSets()
      const group = sets.get(set.find(-0))

      // find, elements, and the group members all read the stored value, so a
      // -0 element never comes back as +0.
      expect(Object.is(set.find(-0), -0)).toBe(true)
      expect(Object.is(set.find(0), -0)).toBe(true)
      expect(Object.is([...set.elements()][0], -0)).toBe(true)
      expect(group).toBeDefined()
      expect(Object.is(group?.[0], -0)).toBe(true)
    })

    it('compares object elements by reference', () => {
      const left = { id: 1 }
      const right = { id: 1 }
      const set = create([left, right])

      expect(set.size).toBe(2)
      expect(set.setCount).toBe(2)
      expect(set.has({ id: 1 })).toBe(false)
      expect(set.areConnected(left, right)).toBe(false)

      expect(set.unite(left, right)).toBe(true)
      expect(set.areConnected(left, right)).toBe(true)
      expect(set.find(left)).toBe(set.find(right))
    })
  })

  describe('capacity growth', () => {
    it('keeps parents and ranks intact across the growth boundary', () => {
      const count = 48
      const set = create<number>()

      for (let value = 0; value < count; value += 1) {
        set.add(value)
      }

      expect(set.size).toBe(count)
      expect(set.setCount).toBe(count)

      // Balanced pairwise merges, which drive ranks as high as they can go.
      for (let stride = 1; stride < count; stride *= 2) {
        for (let value = 0; value + stride < count; value += stride * 2) {
          expect(set.unite(value, value + stride)).toBe(true)
        }
      }

      expect(set.setCount).toBe(1)

      const sets = set.getSets()

      expect(sets.size).toBe(1)
      expect(sets.get(set.find(0))).toHaveLength(count)
    })

    it('preserves sets formed before the storage grows', () => {
      const set = create<number>()

      for (let value = 0; value < 16; value += 1) {
        set.add(value)
      }

      for (let value = 1; value < 16; value += 1) {
        expect(set.unite(0, value)).toBe(true)
      }

      expect(set.setCount).toBe(1)

      for (let value = 16; value < 64; value += 1) {
        set.add(value)
      }

      expect(set.size).toBe(64)
      expect(set.setCount).toBe(49)

      for (let value = 1; value < 16; value += 1) {
        expect(set.areConnected(0, value)).toBe(true)
      }

      expect(set.areConnected(0, 16)).toBe(false)
      expect(set.getSets().get(set.find(0))).toHaveLength(16)
    })

    it('merges across the growth boundary', () => {
      const set = create<number>()

      for (let value = 0; value < 40; value += 1) {
        set.add(value)
        expect(set.find(value)).toBe(value)
      }

      for (let value = 1; value < 40; value += 1) {
        expect(set.unite(value - 1, value)).toBe(true)
      }

      expect(set.setCount).toBe(1)
      expect(set.areConnected(0, 39)).toBe(true)
      expect(set.getSets().get(set.find(39))).toHaveLength(40)
    })
  })
})
