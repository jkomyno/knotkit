import { SegmentedTrieInvalidInputError, type SegmentedKey, segmentedTrie, segmentedTrieCompressed } from 'src'
import { captureError, entry, factories } from './helpers/harness'

const INVALID_KEY = 'A segmented-trie key must be an array of segments'
const INVALID_SEGMENT = 'A segmented-trie key must hold only string segments'

function* generate<V>(entries: readonly { segments: readonly string[]; value: V }[]): Generator<{
  segments: readonly string[]
  value: V
}> {
  for (const e of entries) {
    yield e
  }
}

describe.each(factories)('%s', (_name, create) => {
  describe('construction', () => {
    it('stores every entry of an array', () => {
      const trie = create([entry('google', 1), entry('google_analytics', 2)])

      expect(trie.size).toBe(2)
      expect(trie.has(['google'])).toBe(true)
      expect(trie.get(['google', 'analytics'])).toBe(2)
    })

    it('keeps the last value when a key repeats', () => {
      const trie = create([entry('a', 1), entry('a', 2)])

      expect(trie.size).toBe(1)
      expect(trie.get(['a'])).toBe(2)
    })

    it('accepts a generator', () => {
      const trie = create(generate([entry('a', 1), entry('b_c', 2)]))

      expect(trie.size).toBe(2)
      expect(trie.get(['b', 'c'])).toBe(2)
    })

    it('starts empty without arguments', () => {
      const trie = create<string>()

      expect(trie.size).toBe(0)
      expect([...trie.keys()]).toEqual([])
      expect(trie.longestPrefix(['anything'])).toBeUndefined()
    })

    it('starts empty for an empty iterable', () => {
      const trie = create<number>([])

      expect(trie.size).toBe(0)
      expect([...trie.entries()]).toEqual([])
    })
  })

  describe('set, get, and has', () => {
    it('separates keys that differ only in a later segment', () => {
      const trie = create([entry('a_b', 1), entry('a_c', 2)])

      expect(trie.get(['a', 'b'])).toBe(1)
      expect(trie.get(['a', 'c'])).toBe(2)
      expect(trie.has(['a'])).toBe(false)
    })

    it('compares segments exactly, so case and empty strings matter', () => {
      const trie = create([entry('Google_Analytics', 1), entry('a__b', 2)])

      expect(trie.has(['google', 'analytics'])).toBe(false)
      expect(trie.get(['Google', 'Analytics'])).toBe(1)
      // split('a__b') produces an empty middle segment, which is a legal token.
      expect(trie.get(['a', '', 'b'])).toBe(2)
    })

    it('overwrites a value without changing size', () => {
      const trie = create([entry('a', 1)])

      trie.set(['a'], 2)

      expect(trie.size).toBe(1)
      expect(trie.get(['a'])).toBe(2)
    })

    it('stores values of any type, compared by the caller', () => {
      const trie = create<string[]>([{ segments: ['k'], value: ['v'] }])

      expect(trie.get(['k'])).toEqual(['v'])
      expect(trie.has(['k'])).toBe(true)
    })

    it('misses on an absent key without throwing', () => {
      const trie = create([entry('a_b', 1)])

      expect(trie.has(['a', 'b', 'c'])).toBe(false)
      expect(trie.get([])).toBeUndefined()
      expect(trie.get(['x'])).toBeUndefined()
    })

    it('treats a non-array query as a miss on the reading paths', () => {
      const trie = create([entry('ab', 1)])
      const notArray = 'ab' as unknown as SegmentedKey

      // A string is array-like, so this guards against it walking characters.
      // Only the reading paths miss silently; `delete` throws like every
      // mutating path, in the test below.
      expect(trie.has(notArray)).toBe(false)
      expect(trie.get(notArray)).toBeUndefined()
      expect(trie.longestPrefix(notArray)).toBeUndefined()
    })

    it('rejects a non-array key on the mutating paths', () => {
      const trie = create<number>()
      const notArray = 'ab' as unknown as SegmentedKey

      expect(() => trie.set(notArray, 1)).toThrow(INVALID_KEY)
      expect(() => trie.set(42 as unknown as SegmentedKey, 1)).toThrow(INVALID_KEY)
      expect(() => trie.delete(notArray)).toThrow(INVALID_KEY)
      expect(trie.size).toBe(0)
    })

    it('rejects a non-string segment without storing a partial path', () => {
      const trie = create<number>()

      expect(() => trie.set(['a', 5] as unknown as SegmentedKey, 1)).toThrow(INVALID_SEGMENT)
      expect(trie.size).toBe(0)
      expect(trie.has(['a'])).toBe(false)
      expect([...trie.keys()]).toEqual([])
    })

    it('rejects the holes of a sparse array key', () => {
      const trie = create<number>()
      const sparse = ['a', 'b']
      sparse.length = 3 // index 2 is now a hole, which reads as `undefined`
      const allHoles: string[] = []
      allHoles.length = 2

      expect(() => trie.set(sparse, 1)).toThrow(INVALID_SEGMENT)
      expect(() => trie.delete(allHoles)).toThrow(INVALID_SEGMENT)
      expect(trie.size).toBe(0)
      expect([...trie.keys()]).toEqual([])
    })

    it('carries a machine-readable code on invalid-input errors', () => {
      const error = captureError(() => create<number>().set(42 as unknown as SegmentedKey, 1))

      expect(error).toBeInstanceOf(SegmentedTrieInvalidInputError)
      expect((error as SegmentedTrieInvalidInputError)._tag).toBe('InvalidInputError')
      expect((error as SegmentedTrieInvalidInputError).code).toBe('INVALID_KEY')
    })
  })

  describe('the empty key', () => {
    it('stores and reports the empty key like any other', () => {
      const trie = create([{ segments: [], value: 'default' }])

      expect(trie.size).toBe(1)
      expect(trie.has([])).toBe(true)
      expect(trie.get([])).toBe('default')
      expect([...trie.keys()]).toEqual([[]])
    })

    it('makes longestPrefix answer every query', () => {
      const trie = create([{ segments: [], value: 'default' }, entry('a', 'a')])

      expect(trie.longestPrefix(['a', 'b', 'c'])).toEqual({ segments: ['a'], value: 'a' })
      expect(trie.longestPrefix(['b'])).toEqual({ segments: [], value: 'default' })
      expect(trie.longestPrefix([])).toEqual({ segments: [], value: 'default' })
    })

    it('deletes like any other key', () => {
      const trie = create([{ segments: [], value: 'default' }])

      expect(trie.delete([])).toBe(true)
      expect(trie.size).toBe(0)
      expect(trie.longestPrefix(['x'])).toBeUndefined()
    })
  })

  describe('longestPrefix', () => {
    it('resolves the longest stored prefix, not the first found', () => {
      const trie = create([entry('google', 1), entry('google_analytics', 2), entry('google_ads', 3)])

      expect(trie.longestPrefix(['google', 'analytics', 'run', 'report'])).toEqual({
        segments: ['google', 'analytics'],
        value: 2,
      })
      expect(trie.longestPrefix(['google', 'ads'])).toEqual({ segments: ['google', 'ads'], value: 3 })
      expect(trie.longestPrefix(['google', 'sheets', 'read'])).toEqual({ segments: ['google'], value: 1 })
    })

    it('resolves a slug-catalog workload', () => {
      const knownSlugs = ['google', 'google_analytics', 'zoho', 'zoho_crm', 'internal_search']
      const trie = create(knownSlugs.map((slug, index) => entry(slug, index)))

      const resolve = (toolSlug: string) => {
        const match = trie.longestPrefix(toolSlug.toLowerCase().split('_'))
        return match === undefined ? undefined : match.segments.join('_')
      }

      // Longer match wins even though 'google' is also known.
      expect(resolve('GOOGLE_ANALYTICS_RUN_REPORT')).toBe('google_analytics')
      expect(resolve('ZOHO_CRM_CREATE_DEAL')).toBe('zoho_crm')
      expect(resolve('GOOGLE_SHEETS_READ')).toBe('google')
      expect(resolve('ZILLOW_LIST_PROPERTIES')).toBeUndefined()
    })

    it('returns the query itself when it is stored', () => {
      const trie = create([entry('a_b', 1)])

      expect(trie.longestPrefix(['a', 'b'])).toEqual({ segments: ['a', 'b'], value: 1 })
    })

    it('stops at the first missing segment', () => {
      const trie = create([entry('a_b_c', 1), entry('x', 2)])

      // 'a' and 'a_b' are not stored, so the walk dies at depth 1.
      expect(trie.longestPrefix(['a', 'b', 'd', 'e'])).toBeUndefined()
    })

    it('returns undefined on an empty trie and an unmatched query', () => {
      expect(create<number>().longestPrefix(['a'])).toBeUndefined()

      const trie = create([entry('a_b', 1)])
      expect(trie.longestPrefix(['b', 'a'])).toBeUndefined()
    })

    it('returns fresh arrays that the caller may keep or mutate', () => {
      const trie = create([entry('a_b', 1)])
      const query = ['a', 'b', 'c']

      const match = trie.longestPrefix(query)

      expect(match?.segments).toEqual(['a', 'b'])
      expect(match?.segments).not.toBe(query)

      // The returned array is fresh, so the caller may keep or mutate it.
      ;(match?.segments as string[] | undefined)?.push('mutated')

      expect(trie.longestPrefix(['a', 'b', 'c'])?.segments).toEqual(['a', 'b'])
    })

    it('treats a non-string segment mid-query as the end of the walk', () => {
      const trie = create([entry('a', 1)])
      const query = ['a', 5] as unknown as readonly string[]

      expect(trie.longestPrefix(query)).toEqual({ segments: ['a'], value: 1 })
    })
  })

  describe('delete', () => {
    it('removes a leaf key entirely', () => {
      const trie = create([entry('a', 1), entry('b', 2)])

      expect(trie.delete(['a'])).toBe(true)
      expect(trie.size).toBe(1)
      expect(trie.has(['a'])).toBe(false)
      expect([...trie.keys()]).toEqual([['b']])
    })

    it('keeps the stored prefix of a longer key', () => {
      const trie = create([entry('a', 1), entry('a_b', 2)])

      expect(trie.delete(['a', 'b'])).toBe(true)
      expect(trie.has(['a'])).toBe(true)
      expect(trie.longestPrefix(['a', 'b', 'c'])).toEqual({ segments: ['a'], value: 1 })
    })

    it('keeps the extensions of a deleted prefix', () => {
      const trie = create([entry('a', 1), entry('a_b', 2), entry('a_b_c', 3)])

      expect(trie.delete(['a'])).toBe(true)

      expect(trie.has(['a'])).toBe(false)
      expect(trie.get(['a', 'b'])).toBe(2)
      expect(trie.get(['a', 'b', 'c'])).toBe(3)
      expect(trie.longestPrefix(['a', 'b', 'c'])).toEqual({ segments: ['a', 'b', 'c'], value: 3 })
    })

    it('prunes the branch a delete emptied', () => {
      const trie = create([entry('a_b_c', 1)])

      expect(trie.delete(['a', 'b', 'c'])).toBe(true)
      expect([...trie.keys()]).toEqual([])
      expect(trie.size).toBe(0)

      // The pruned path is gone: re-walking it reports nothing stored.
      expect(trie.longestPrefix(['a', 'b', 'c'])).toBeUndefined()
    })

    it('re-inserts after a delete', () => {
      const trie = create([entry('a_b', 1)])

      expect(trie.delete(['a', 'b'])).toBe(true)
      expect(trie.delete(['a', 'b'])).toBe(false)

      trie.set(['a', 'b'], 2)

      expect(trie.size).toBe(1)
      expect(trie.get(['a', 'b'])).toBe(2)
    })

    it('returns false for an absent key or an inner node without mutating', () => {
      const trie = create([entry('a_b_c', 1)])

      expect(trie.delete(['a'])).toBe(false)
      expect(trie.delete(['a', 'b'])).toBe(false)
      expect(trie.delete(['x'])).toBe(false)
      expect(trie.size).toBe(1)
      expect(trie.get(['a', 'b', 'c'])).toBe(1)
    })
  })

  describe('keys and entries', () => {
    it('walks keys depth-first, each before its extensions', () => {
      const trie = create([entry('b_c', 1), entry('a', 2), entry('b', 3), entry('a_x', 4)])

      expect([...trie.keys()]).toEqual([['b'], ['b', 'c'], ['a'], ['a', 'x']])
    })

    it('lists the empty key first', () => {
      const trie = create([entry('a', 1), { segments: [], value: 2 }])

      expect([...trie.keys()]).toEqual([[], ['a']])
    })

    it('pairs each key with its value in entries', () => {
      const trie = create([entry('a_b', 1), entry('a', 2)])

      expect([...trie.entries()]).toEqual([
        { segments: ['a'], value: 2 },
        { segments: ['a', 'b'], value: 1 },
      ])
    })

    it('covers the keys present when the call was made', () => {
      const trie = create([entry('a', 1)])
      const keys = trie.keys()
      const entries = trie.entries()

      trie.set(['b'], 2)
      trie.delete(['a'])

      expect([...keys]).toEqual([['a']])
      expect([...entries]).toEqual([{ segments: ['a'], value: 1 }])
    })

    it('returns a fresh iterator on every call', () => {
      const trie = create([entry('a', 1), entry('b', 2)])
      const first = trie.keys()

      first.next()

      expect([...trie.keys()]).toEqual([['a'], ['b']])
      expect([...first]).toEqual([['b']])
    })

    it('drives a for-of loop', () => {
      const trie = create([entry('a', 1)])
      const seen: string[] = []

      for (const key of trie.keys()) {
        seen.push(key.join('_'))
      }

      expect(seen).toEqual(['a'])
    })
  })

  describe('storage layouts', () => {
    it('carries a stable kind discriminant per factory', () => {
      expect(segmentedTrie<number>().kind).toBe('segment')
      expect(segmentedTrieCompressed<number>().kind).toBe('compressed')
    })

    it('packs a non-branching run into one edge and still resolves it', () => {
      const trie = segmentedTrieCompressed([entry('a_b_c', 1), entry('a_b_d', 2)])

      expect(trie.size).toBe(2)
      expect(trie.get(['a', 'b', 'c'])).toBe(1)
      expect(trie.get(['a', 'b', 'd'])).toBe(2)
      expect(trie.longestPrefix(['a', 'b', 'c', 'tail'])).toEqual({ segments: ['a', 'b', 'c'], value: 1 })
      // The shared run is not itself a key until something stores it.
      expect(trie.has(['a', 'b'])).toBe(false)
      expect(trie.longestPrefix(['a', 'b', 'x'])).toBeUndefined()
    })

    it('splits an edge when a key ends inside it', () => {
      const trie = segmentedTrieCompressed([entry('a_b_c', 1)])

      trie.set(['a', 'b'], 2)

      expect(trie.size).toBe(2)
      expect(trie.get(['a', 'b'])).toBe(2)
      expect(trie.get(['a', 'b', 'c'])).toBe(1)
      expect([...trie.keys()]).toEqual([
        ['a', 'b'],
        ['a', 'b', 'c'],
      ])
    })

    it('splits an edge when a key diverges inside it', () => {
      const trie = segmentedTrieCompressed([entry('a_b_c', 1)])

      trie.set(['a', 'x'], 2)

      expect(trie.size).toBe(2)
      expect(trie.get(['a', 'x'])).toBe(2)
      expect(trie.get(['a', 'b', 'c'])).toBe(1)
      expect(trie.has(['a', 'b'])).toBe(false)
    })

    it('reports a miss when a key or query ends inside an edge', () => {
      const trie = segmentedTrieCompressed([entry('a_b_c', 1)])

      expect(trie.has(['a', 'b'])).toBe(false)
      expect(trie.get(['a'])).toBeUndefined()
      expect(trie.delete(['a', 'b'])).toBe(false)
      expect(trie.size).toBe(1)
    })

    it('prunes emptied edges and re-splits on re-insert', () => {
      const trie = segmentedTrieCompressed([entry('a_b_c', 1), entry('a_b_d', 2)])

      expect(trie.delete(['a', 'b', 'c'])).toBe(true)
      expect(trie.get(['a', 'b', 'd'])).toBe(2)

      expect(trie.delete(['a', 'b', 'd'])).toBe(true)
      expect(trie.size).toBe(0)
      expect([...trie.keys()]).toEqual([])

      trie.set(['a', 'b'], 3)
      expect(trie.get(['a', 'b'])).toBe(3)
      expect([...trie.keys()]).toEqual([['a', 'b']])
    })

    it('merges a single-child chain back after a delete and re-splits on re-insert', () => {
      const trie = segmentedTrieCompressed([entry('a', 1), entry('a_b', 2), entry('a_b_c', 3)])

      expect(trie.delete(['a', 'b'])).toBe(true)

      expect(trie.size).toBe(2)
      expect([...trie.keys()]).toEqual([['a'], ['a', 'b', 'c']])
      expect(trie.get(['a', 'b', 'c'])).toBe(3)
      expect(trie.longestPrefix(['a', 'b', 'c', 'tail'])).toEqual({ segments: ['a', 'b', 'c'], value: 3 })
      expect(trie.has(['a', 'b'])).toBe(false)

      trie.set(['a', 'b'], 4)
      expect([...trie.keys()]).toEqual([['a'], ['a', 'b'], ['a', 'b', 'c']])
      expect(trie.get(['a', 'b'])).toBe(4)
    })

    it('keeps iteration depth-first with keys before extensions', () => {
      const trie = segmentedTrieCompressed([entry('a_b_c', 1), entry('a', 2), entry('z', 3)])

      expect([...trie.keys()]).toEqual([['a'], ['a', 'b', 'c'], ['z']])
    })

    it('agrees with the uncompressed layout on a shared-prefix workload', () => {
      const words = ['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']
      const keys = words.map((_, depth) => words.slice(0, depth + 1))
      const plain = segmentedTrie(keys.map((segments, index) => ({ segments, value: index })))
      const compressed = segmentedTrieCompressed(keys.map((segments, index) => ({ segments, value: index })))

      expect([...compressed.entries()]).toEqual([...plain.entries()])
      expect(compressed.longestPrefix([...words, 'tail'])).toEqual(plain.longestPrefix([...words, 'tail']))
    })
  })

  describe('shared prefixes', () => {
    it('stores a long common path once and resolves through it', () => {
      const words = ['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']
      const trie = create<number>()

      for (let depth = 1; depth <= words.length; depth += 1) {
        trie.set(words.slice(0, depth), depth)
      }

      expect(trie.size).toBe(words.length)
      expect(trie.get(words.slice(0, 4))).toBe(4)

      // Every shorter stored prefix still resolves after the deepest is deleted.
      expect(trie.delete(words.slice(0, 8))).toBe(true)
      expect(trie.longestPrefix([...words, 'tail'])).toEqual({ segments: words.slice(0, 7), value: 7 })
    })

    it('distinguishes a key from its prefix extensions at every depth', () => {
      const trie = create([entry('a_b_c_d', 1), entry('a_b_c', 2), entry('a_b', 3), entry('a', 4)])

      expect(trie.longestPrefix(['a', 'b', 'c', 'd', 'e'])).toEqual({ segments: ['a', 'b', 'c', 'd'], value: 1 })
      expect(trie.delete(['a', 'b', 'c', 'd'])).toBe(true)
      expect(trie.longestPrefix(['a', 'b', 'c', 'd', 'e'])).toEqual({ segments: ['a', 'b', 'c'], value: 2 })
      expect(trie.delete(['a', 'b', 'c'])).toBe(true)
      expect(trie.longestPrefix(['a', 'b', 'c'])).toEqual({ segments: ['a', 'b'], value: 3 })
    })
  })
})
