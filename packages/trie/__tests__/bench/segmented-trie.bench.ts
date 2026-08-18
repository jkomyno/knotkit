import { bench, describe } from 'vitest'
import { type SegmentedTrieEntry, segmentedTrie, segmentedTrieCompressed } from 'src'

/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
const benchmarkSink = new Float64Array(1)

/**
 * Fixed sample counts keep Tinybench's retained timing arrays bounded. The
 * construct bodies allocate a whole structure per iteration, so they mirror
 * the disjoint-set budget: many samples at 1_000 keys, a handful at 100_000.
 */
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

/**
 * The lookup bodies only read, so unlike `@knotkit/disjoint-set`'s suite they
 * do not need to rebuild inside the timed body: nothing a lookup does can
 * flatten or otherwise perturb the structure. Building once outside the body
 * is also the workload the package exists for, a matcher constructed from a
 * fixed catalog and queried many times, and it keeps construction garbage out
 * of the lookup samples.
 */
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

interface BenchRunOptions {
  readonly iterations: number
  readonly time: number
  readonly warmupIterations: number
  readonly warmupTime: number
}

interface BenchConfig {
  /** Number of unique keys in the corpus. */
  readonly size: number
  readonly construct: BenchRunOptions
  readonly lookup: BenchRunOptions
}

const CONFIGS: readonly BenchConfig[] = [
  { size: 1_000, construct: SMALL_CONSTRUCT_OPTIONS, lookup: SMALL_LOOKUP_OPTIONS },
  { size: 100_000, construct: LARGE_CONSTRUCT_OPTIONS, lookup: LARGE_LOOKUP_OPTIONS },
]

/** Number of queries every lookup body resolves. */
const QUERY_COUNT = 10_000

/**
 * Deterministic Park-Miller generator, so every implementation benches the
 * identical corpus on every run. Replaces `Math.random`, which would make
 * runs incomparable.
 */
function makeRandom(seed: number): () => number {
  let state = seed % 2_147_483_647

  return () => {
    state = (state * 48_271) % 2_147_483_647
    return state
  }
}

/** Vocabulary for generated slugs, sized so 4-segment spaces cover 100_000 unique keys. */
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

/** Trailing action words, disjoint from the vocabulary so no query itself is ever a stored key. */
const ACTIONS = ['create', 'get', 'list', 'report', 'run', 'search'] as const

/**
 * Unique underscore-joined slugs of `minDepth`..`maxDepth` words, sampled
 * uniformly. Sampling from a modest vocabulary makes keys collide and share
 * leading segments, the shape a real slug catalog has.
 */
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

/**
 * Unique slash-joined paths of 8..12 long components, the file-path or
 * package-name shape. Depth is what separates the two implementations'
 * asymptotics: the naive scan copies a prefix string per candidate step, so
 * its cost grows with query depth even when nothing matches, while the trie
 * pays one lookup per segment and stops.
 */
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

/**
 * Slug-style queries: a stored base plus one or two trailing action words,
 * so the longest match sits one or two segments below the full query,
 * exactly where a command name sits below its catalog entry. Neither the
 * full query nor the empty prefix can match, which keeps the naive scan and
 * the trie walk in agreement.
 */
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

/**
 * Adversarial misses: a stored key with its last component replaced by one
 * outside the vocabulary. The query shares every stored segment down to the
 * second-to-last and then diverges, so the trie walks its deepest path and
 * the naive scan re-joins every candidate before giving up.
 */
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

/**
 * Naive baseline: the slice-and-rejoin scan a caller writes before reaching
 * for a trie.
 * It builds a `Set` of joined keys, then resolves a query by testing
 * ever-shorter re-joined prefixes against it, from the full length minus one
 * down to a single segment. Each candidate costs one slice, one join over a
 * string as long as the prefix, and one hash.
 */
function makeNaivePrefixMatcher(
  knownSlugs: readonly string[],
  delimiter: string,
): (query: string) => string | undefined {
  const known = new Set(knownSlugs)

  return (query: string) => {
    const segments = query.split(delimiter)

    for (let end = segments.length - 1; end >= 1; end -= 1) {
      const candidate = segments.slice(0, end).join(delimiter)

      if (known.has(candidate)) {
        return candidate
      }
    }

    return undefined
  }
}

/** Trie entries for a joined key corpus, split once the way a caller building the trie would. */
function trieEntriesOf(slugs: readonly string[], delimiter: string): SegmentedTrieEntry<number>[] {
  return slugs.map((slug, index) => ({ segments: slug.split(delimiter), value: index }))
}

for (const { size, construct, lookup } of CONFIGS) {
  const label = size.toLocaleString()

  // The slug corpus models a command catalog: mixed 1..4-word keys. The deep
  // corpus isolates the depth asymptotic with 8..12-component paths.
  const slugs = makeSlugCorpus(size, 1, 4, 2_026_081_8)
  const paths = makeDeepCorpus(size, 902_107)
  const slugHits = makeHitQueries(slugs, QUERY_COUNT, 777, '_')
  const slugMisses = makeMissQueries(slugs, QUERY_COUNT, 424_242, '_')
  const pathHits = makeHitQueries(paths, QUERY_COUNT, 555, '/')
  const pathMisses = makeMissQueries(paths, QUERY_COUNT, 111, '/')

  // Exact-match probes cycle the slug corpus deterministically.
  const exactQueries = Array.from({ length: QUERY_COUNT }, (_, index) => slugs[(index * 48_271 + 11) % slugs.length])

  // Construction: each implementation pays its natural preprocessing. The
  // trie splits every key once, the way a caller building it from joined
  // strings would, while the Set and Map key on the joined strings directly.
  // Reading `size` back keeps the structures observable.
  describe(`construct (N = ${label})`, () => {
    bench(
      'segmentedTrie',
      () => {
        benchmarkSink[0] = segmentedTrie(trieEntriesOf(slugs, '_')).size
      },
      construct,
    )

    bench(
      'segmentedTrieCompressed',
      () => {
        benchmarkSink[0] = segmentedTrieCompressed(trieEntriesOf(slugs, '_')).size
      },
      construct,
    )

    bench(
      'Set<string>',
      () => {
        benchmarkSink[0] = new Set(slugs).size
      },
      construct,
    )

    bench(
      'Map<string, number>',
      () => {
        benchmarkSink[0] = new Map(slugs.map((slug, index) => [slug, index] as const)).size
      },
      construct,
    )
  })

  // `longestPrefix` over slug-shaped queries against prebuilt structures.
  // Hits match one or two segments below the full query, the shape the naive
  // scan handles best, because its candidate loop stops after one or two
  // joins. Misses walk past every stored prefix first, its worst case.
  describe(`longestPrefix slug queries (N = ${label})`, () => {
    const trie = segmentedTrie(trieEntriesOf(slugs, '_'))
    const compressedSlugTrie = segmentedTrieCompressed(trieEntriesOf(slugs, '_'))
    const naiveHits = makeNaivePrefixMatcher(slugs, '_')

    bench(
      'segmentedTrie, hits',
      () => {
        let resolved = 0

        for (const query of slugHits) {
          if (trie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'segmentedTrieCompressed, hits',
      () => {
        let resolved = 0

        for (const query of slugHits) {
          if (compressedSlugTrie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'naive Set slice-and-rejoin, hits',
      () => {
        let resolved = 0

        for (const query of slugHits) {
          if (naiveHits(query) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'segmentedTrie, misses',
      () => {
        let resolved = 0

        for (const query of slugMisses) {
          if (trie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'segmentedTrieCompressed, misses',
      () => {
        let resolved = 0

        for (const query of slugMisses) {
          if (compressedSlugTrie.longestPrefix(query.split('_')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'naive Set slice-and-rejoin, misses',
      () => {
        let resolved = 0

        for (const query of slugMisses) {
          if (naiveHits(query) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )
  })

  // `longestPrefix` over 8..12-segment path queries against prebuilt
  // structures. Every hit query appends one component to a stored path, so
  // the naive scan stops after a single join on hits but pays a join per
  // candidate on misses, where the trie pays one Map lookup per segment and
  // allocates nothing.
  describe(`longestPrefix deep path queries (N = ${label})`, () => {
    const trie = segmentedTrie(trieEntriesOf(paths, '/'))
    const compressed = segmentedTrieCompressed(trieEntriesOf(paths, '/'))
    const naive = makeNaivePrefixMatcher(paths, '/')

    bench(
      'segmentedTrie, hits',
      () => {
        let resolved = 0

        for (const query of pathHits) {
          if (trie.longestPrefix(query.split('/')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'segmentedTrieCompressed, hits',
      () => {
        let resolved = 0

        for (const query of pathHits) {
          if (compressed.longestPrefix(query.split('/')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'naive Set slice-and-rejoin, hits',
      () => {
        let resolved = 0

        for (const query of pathHits) {
          if (naive(query) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'segmentedTrie, misses',
      () => {
        let resolved = 0

        for (const query of pathMisses) {
          if (trie.longestPrefix(query.split('/')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'segmentedTrieCompressed, misses',
      () => {
        let resolved = 0

        for (const query of pathMisses) {
          if (compressed.longestPrefix(query.split('/')) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )

    bench(
      'naive Set slice-and-rejoin, misses',
      () => {
        let resolved = 0

        for (const query of pathMisses) {
          if (naive(query) !== undefined) {
            resolved += 1
          }
        }

        benchmarkSink[0] = resolved
      },
      lookup,
    )
  })

  // Exact `get` over stored keys against a prebuilt Map, to show what the
  // trie is not: a Map keyed on the joined string resolves exact matches with
  // one hash of the whole key and is the right structure when no prefix ever
  // needs to resolve.
  describe(`exact get of stored keys (N = ${label})`, () => {
    const trie = segmentedTrie(trieEntriesOf(slugs, '_'))
    const compressedSlugTrie = segmentedTrieCompressed(trieEntriesOf(slugs, '_'))
    const map = new Map(slugs.map((slug, index) => [slug, index] as const))

    bench(
      'segmentedTrie',
      () => {
        let checksum = 0

        for (const query of exactQueries) {
          const value = trie.get(query.split('_'))

          if (value !== undefined) {
            checksum += value
          }
        }

        benchmarkSink[0] = checksum
      },
      lookup,
    )

    bench(
      'segmentedTrieCompressed',
      () => {
        let checksum = 0

        for (const query of exactQueries) {
          const value = compressedSlugTrie.get(query.split('_'))

          if (value !== undefined) {
            checksum += value
          }
        }

        benchmarkSink[0] = checksum
      },
      lookup,
    )

    bench(
      'Map<string, number>',
      () => {
        let checksum = 0

        for (const query of exactQueries) {
          const value = map.get(query)

          if (value !== undefined) {
            checksum += value
          }
        }

        benchmarkSink[0] = checksum
      },
      lookup,
    )
  })
}
