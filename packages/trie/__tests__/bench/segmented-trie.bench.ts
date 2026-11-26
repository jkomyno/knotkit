import { benchmarkSink } from 'knotkit/testing'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { type SegmentedTrieEntry, uncompressedSegmentedTrie, compressedSegmentedTrie } from '../../src'

const sink = benchmarkSink()

const SMALL_CONSTRUCT_OPTIONS = {
  iterations: 1_000,
  time: 0,
  warmupIterations: 100,
  warmupTime: 0,
} as const

const LARGE_CONSTRUCT_OPTIONS = {
  iterations: 30,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const SMALL_LOOKUP_OPTIONS = {
  iterations: 2_000,
  time: 0,
  warmupIterations: 200,
  warmupTime: 0,
} as const

const LARGE_LOOKUP_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

/** Comparison rows run serially inside one test, so deep-path queries need a shared timeout. */
const DEEP_PATH_BENCHMARK_TIMEOUT = 180_000

interface BenchRunOptions {
  readonly iterations: number
  readonly time: number
  readonly warmupIterations: number
  readonly warmupTime: number
}

interface BenchConfig {
  readonly size: number
  readonly construct: BenchRunOptions
  readonly lookup: BenchRunOptions
}

const CONFIGS: readonly BenchConfig[] = [
  { size: 1_000, construct: SMALL_CONSTRUCT_OPTIONS, lookup: SMALL_LOOKUP_OPTIONS },
  { size: 100_000, construct: LARGE_CONSTRUCT_OPTIONS, lookup: LARGE_LOOKUP_OPTIONS },
]

const QUERY_COUNT = 10_000

function makeRandom(seed: number): () => number {
  let state = seed % 2_147_483_647

  return () => {
    state = (state * 48_271) % 2_147_483_647
    return state
  }
}

const VOCAB = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliet',
  'kilo',
  'lima',
  'mike',
  'november',
  'oscar',
  'papa',
  'quebec',
  'romeo',
  'sierra',
  'tango',
  'uniform',
  'victor',
  'whiskey',
  'xray',
  'yankee',
  'zulu',
  'amber',
  'basalt',
  'cobalt',
  'dune',
  'ember',
  'flint',
  'garnet',
  'hematite',
  'iris',
  'jasper',
  'krypton',
  'lunar',
  'magnet',
  'nickel',
  'onyx',
  'opal',
  'quartz',
  'rutile',
  'sable',
  'topaz',
  'umber',
  'verdigris',
] as const

const ACTIONS = ['create', 'get', 'list', 'report', 'run', 'search'] as const

function makeSlugCorpus(count: number, minDepth: number, maxDepth: number, seed: number): string[] {
  const next = makeRandom(seed)
  const unique = new Set<string>()

  while (unique.size < count) {
    const depth = minDepth + (next() % (maxDepth - minDepth + 1))
    const words: string[] = []

    for (let index = 0; index < depth; index += 1) {
      words.push(VOCAB[next() % VOCAB.length])
    }

    unique.add(words.join('_'))
  }

  return [...unique]
}

function makeDeepCorpus(count: number, seed: number): string[] {
  const next = makeRandom(seed)
  const unique = new Set<string>()

  while (unique.size < count) {
    const depth = 8 + (next() % 5)
    const words: string[] = []

    for (let index = 0; index < depth; index += 1) {
      words.push(`component${next() % 64}name`)
    }

    unique.add(words.join('/'))
  }

  return [...unique]
}

function makeHitQueries(bases: readonly string[], count: number, seed: number, suffix: string): string[] {
  const next = makeRandom(seed)
  const queries: string[] = []

  for (let index = 0; index < count; index += 1) {
    const base = bases[next() % bases.length]
    const first = ACTIONS[next() % ACTIONS.length]
    const query =
      next() % 2 === 0
        ? `${base}${suffix}${first}`
        : `${base}${suffix}${first}${suffix}${ACTIONS[next() % ACTIONS.length]}`

    queries.push(query)
  }

  return queries
}

function makeMissQueries(bases: readonly string[], count: number, seed: number, delimiter: string): string[] {
  const next = makeRandom(seed)
  const queries: string[] = []

  for (let index = 0; index < count; index += 1) {
    const words = bases[next() % bases.length].split(delimiter)

    words[words.length - 1] = 'zzz'
    queries.push(words.join(delimiter))
  }

  return queries
}

function makeNaivePrefixMatcher(
  knownSlugs: readonly string[],
  delimiter: string,
): (query: string) => string | undefined {
  const known = new Set(knownSlugs)

  return (query: string) => {
    const segments = query.split(delimiter)

    if (known.has(query)) {
      return query
    }

    for (let end = segments.length - 1; end >= 1; end -= 1) {
      const candidate = segments.slice(0, end).join(delimiter)

      if (known.has(candidate)) {
        return candidate
      }
    }

    return undefined
  }
}

function trieEntriesOf(slugs: readonly string[], delimiter: string): SegmentedTrieEntry<number>[] {
  return slugs.map((slug, index) => ({ segments: slug.split(delimiter), value: index }))
}

for (const { size, construct, lookup } of CONFIGS) {
  const label = size.toLocaleString()
  const slugs = makeSlugCorpus(size, 1, 4, 2_026_081_8)
  const paths = makeDeepCorpus(size, 902_107)
  const slugHits = makeHitQueries(slugs, QUERY_COUNT, 777, '_')
  const slugMisses = makeMissQueries(slugs, QUERY_COUNT, 424_242, '_')
  const pathHits = makeHitQueries(paths, QUERY_COUNT, 555, '/')
  const pathMisses = makeMissQueries(paths, QUERY_COUNT, 111, '/')
  const exactQueries = Array.from({ length: QUERY_COUNT }, (_, index) => slugs[(index * 48_271 + 11) % slugs.length])

  test(`construct (N = ${label})`, async ({ bench }) => {
    await bench.compare(
      bench('uncompressedSegmentedTrie', () => {
        sink[0] = uncompressedSegmentedTrie(trieEntriesOf(slugs, '_')).size
      }),
      bench('compressedSegmentedTrie', () => {
        sink[0] = compressedSegmentedTrie(trieEntriesOf(slugs, '_')).size
      }),
      bench('Set<string>', () => {
        sink[0] = new Set(slugs).size
      }),
      bench('Map<string, number>', () => {
        sink[0] = new Map(slugs.map((slug, index) => [slug, index] as const)).size
      }),
      construct,
    )
  })

  test(`longestPrefix slug queries (N = ${label})`, async ({ bench }) => {
    const trie = uncompressedSegmentedTrie(trieEntriesOf(slugs, '_'))
    const compressedSlugTrie = compressedSegmentedTrie(trieEntriesOf(slugs, '_'))
    const naive = makeNaivePrefixMatcher(slugs, '_')

    for (const queries of [slugHits, slugMisses, exactQueries]) {
      for (const query of queries) {
        const segments = query.split('_')
        const expected = naive(query)

        assert.equal(trie.longestPrefix(segments)?.segments.join('_'), expected, query)
        assert.equal(compressedSlugTrie.longestPrefix(segments)?.segments.join('_'), expected, query)
      }
    }

    await bench.compare(
      bench('uncompressedSegmentedTrie, hits', () => {
        let resolved = 0

        for (const query of slugHits) {
          if (trie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        sink[0] = resolved
      }),
      bench('compressedSegmentedTrie, hits', () => {
        let resolved = 0

        for (const query of slugHits) {
          if (compressedSlugTrie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        sink[0] = resolved
      }),
      bench('naive Set slice-and-rejoin, hits', () => {
        let resolved = 0

        for (const query of slugHits) {
          if (naive(query) !== undefined) {
            resolved += 1
          }
        }

        sink[0] = resolved
      }),
      bench('uncompressedSegmentedTrie, misses', () => {
        let resolved = 0

        for (const query of slugMisses) {
          if (trie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        sink[0] = resolved
      }),
      bench('compressedSegmentedTrie, misses', () => {
        let resolved = 0

        for (const query of slugMisses) {
          if (compressedSlugTrie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        sink[0] = resolved
      }),
      bench('naive Set slice-and-rejoin, misses', () => {
        let resolved = 0

        for (const query of slugMisses) {
          if (naive(query) !== undefined) {
            resolved += 1
          }
        }

        sink[0] = resolved
      }),
      lookup,
    )
  })

  test(
    `longestPrefix deep path queries (N = ${label})`,
    async ({ bench }) => {
      const trie = uncompressedSegmentedTrie(trieEntriesOf(paths, '/'))
      const compressed = compressedSegmentedTrie(trieEntriesOf(paths, '/'))
      const naive = makeNaivePrefixMatcher(paths, '/')

      await bench.compare(
        bench('uncompressedSegmentedTrie, hits', () => {
          let resolved = 0

          for (const query of pathHits) {
            if (trie.longestPrefix(query.split('/')) !== undefined) {
              resolved += 1
            }
          }

          sink[0] = resolved
        }),
        bench('compressedSegmentedTrie, hits', () => {
          let resolved = 0

          for (const query of pathHits) {
            if (compressed.longestPrefix(query.split('/')) !== undefined) {
              resolved += 1
            }
          }

          sink[0] = resolved
        }),
        bench('naive Set slice-and-rejoin, hits', () => {
          let resolved = 0

          for (const query of pathHits) {
            if (naive(query) !== undefined) {
              resolved += 1
            }
          }

          sink[0] = resolved
        }),
        bench('uncompressedSegmentedTrie, misses', () => {
          let resolved = 0

          for (const query of pathMisses) {
            if (trie.longestPrefix(query.split('/')) !== undefined) {
              resolved += 1
            }
          }

          sink[0] = resolved
        }),
        bench('compressedSegmentedTrie, misses', () => {
          let resolved = 0

          for (const query of pathMisses) {
            if (compressed.longestPrefix(query.split('/')) !== undefined) {
              resolved += 1
            }
          }

          sink[0] = resolved
        }),
        bench('naive Set slice-and-rejoin, misses', () => {
          let resolved = 0

          for (const query of pathMisses) {
            if (naive(query) !== undefined) {
              resolved += 1
            }
          }

          sink[0] = resolved
        }),
        lookup,
      )
    },
    DEEP_PATH_BENCHMARK_TIMEOUT,
  )

  test(`exact get of stored keys (N = ${label})`, async ({ bench }) => {
    const trie = uncompressedSegmentedTrie(trieEntriesOf(slugs, '_'))
    const compressedSlugTrie = compressedSegmentedTrie(trieEntriesOf(slugs, '_'))
    const map = new Map(slugs.map((slug, index) => [slug, index] as const))
    const segmentedQueries = exactQueries.map((query) => query.split('_'))

    await bench.compare(
      bench('uncompressedSegmentedTrie', () => {
        let checksum = 0

        for (const query of exactQueries) {
          const value = trie.get(query.split('_'))

          if (value !== undefined) {
            checksum += value
          }
        }

        sink[0] = checksum
      }),
      bench('compressedSegmentedTrie', () => {
        let checksum = 0

        for (const query of exactQueries) {
          const value = compressedSlugTrie.get(query.split('_'))

          if (value !== undefined) {
            checksum += value
          }
        }

        sink[0] = checksum
      }),
      bench('compressedSegmentedTrie, pre-split keys', () => {
        let checksum = 0

        for (const segments of segmentedQueries) {
          checksum += compressedSlugTrie.get(segments) ?? 0
        }

        sink[0] = checksum
      }),
      bench('Map<string, number>', () => {
        let checksum = 0

        for (const query of exactQueries) {
          const value = map.get(query)

          if (value !== undefined) {
            checksum += value
          }
        }

        sink[0] = checksum
      }),
      lookup,
    )
  })
}
