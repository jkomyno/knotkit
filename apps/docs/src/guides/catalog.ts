/**
 * The guides: one task each, one runnable snippet each. This list is the one
 * taxonomy for the guides index, the sidebar, and the generated pages.
 */
export interface Guide {
  /** The snippet file, src/guides/<slug>.ts, and the page URL, /guides/<slug>/. */
  readonly slug: string
  /** A task, phrased as the reader would ask for it. */
  readonly title: string
  /** One sentence: what the snippet does and with which module. */
  readonly lead: string
  /** What to know before using it for real, and where to go next. */
  readonly note: string
  /** Modules the snippet imports; the first one is linked as the reference. */
  readonly modules: readonly string[]
}

export interface GuideGroup {
  readonly label: string
  readonly guides: readonly Guide[]
}

export const guideGroups: readonly GuideGroup[] = [
  {
    label: 'Queues and ordering',
    guides: [
      {
        slug: 'top-k',
        title: 'Keep the k largest values of a stream',
        lead: 'Hold a min heap of size `k` and replace its root whenever a larger value arrives.',
        note: 'Each value costs one comparison against the root and, when it is admitted, one sift of `O(log k)`. Memory stays at `k` values however long the stream runs.',
        modules: ['heap'],
      },
      {
        slug: 'reprioritize',
        title: 'Change the priority of queued work',
        lead: 'An indexed priority queue finds a queued item by its value and moves it in place.',
        note: 'Use an indexed queue when jobs can change priority while they wait. The first key lookup or update builds the index in `O(n)`. After that, a binary queue finds an entry by value and changes its priority in `O(log n)`.',
        modules: ['heap'],
      },
      {
        slug: 'budgeted-coverage',
        title: 'Pick the k items that cover the most',
        lead: 'Lazy greedy keeps every candidate in a max heap keyed by its last known gain and re-evaluates only the top.',
        note: 'Gains only shrink as the selection grows, so a stale gain is an upper bound: when the refreshed top still beats every other bound, it is the greedy choice without evaluating the rest. [The algorithm page](/problems/budget-allocation/) explains the guarantee and the measured savings.',
        modules: ['heap'],
      },
      {
        slug: 'merge-sorted',
        title: 'Read the first n items of several sorted lists',
        lead: 'Merge sorted inputs lazily, and stop as soon as you have enough.',
        note: 'The merge reads one item per input to start, then only from the input it last took from. Breaking out of the loop closes every input, so a page of results costs the page, not the whole input.',
        modules: ['sorted-merge', 'heap'],
      },
      {
        slug: 'rolling-average',
        title: 'Compute a rolling average over the last n values',
        lead: 'A bounded deque returns the value a push evicts, so the running sum subtracts exactly what left the window.',
        note: 'Each observation is `O(1)`. The `Float64Array` layout stores eight bytes per slot and accepts only numbers. Use `arrayDeque` for other values.',
        modules: ['deque'],
      },
    ],
  },
  {
    label: 'Sets and caches',
    guides: [
      {
        slug: 'dedupe-ids',
        title: 'Deduplicate records by numeric id',
        lead: 'A Roaring bitset records which ids you have seen in about two bytes per id, or one bit per possible id once ids are dense.',
        note: 'Ids must be integers from 0 to 2³² − 1. For other keys, a `Set` is the right tool.',
        modules: ['bitset'],
      },
      {
        slug: 'bounded-cache',
        title: 'Cap a cache by entry count',
        lead: 'A SIEVE cache keeps at most `capacity` entries and returns what it evicted from every `set`.',
        note: 'The same options also bound total weight with `weigh`, and expire entries with `timeToLive` and a clock you pass in. The module page compares SIEVE, LRU, and S3-FIFO on a scan-heavy trace.',
        modules: ['cache'],
      },
      {
        slug: 'per-client-rate-limit',
        title: 'Limit each client to a request rate',
        lead: 'A keyed table builds one rate-limit meter per client, spends and refuses weight on that client alone, and forgets a client only once its meter would decide like a fresh one.',
        note: 'The table holds at most `maxKeyCount` clients, and `whenFull` decides what a client it cannot hold is told. On the pinned per-client trace, the `fixed-window` meter this snippet uses keeps 64 clients in 52.6 KB where a `Map` of counters keeps 4,146 in 684.1 KB, at about 7 times the cost per decision: [the measurements](/problems/per-client-rate-limit/).',
        modules: ['rate-limit'],
      },
      {
        slug: 'connected-groups',
        title: 'Find which items are connected',
        lead: 'A disjoint set merges groups as links arrive and answers whether two items are in the same group.',
        note: '`unite` returns `false` when the two items were already connected, which is how Kruskal and cycle detection count useful edges. Use `indexedDisjointSet` when the items are dense integer ids.',
        modules: ['disjoint-set'],
      },
    ],
  },
  {
    label: 'Randomness and statistics',
    guides: [
      {
        slug: 'seeded-shuffle',
        title: 'Shuffle reproducibly from a seed',
        lead: 'Pass a seeded random source to `shuffled`, and the same seed gives the same order on every machine.',
        note: 'Nothing in Knotkit seeds itself. Record the seed with the result, and anyone can replay it.',
        modules: ['sampling', 'prng'],
      },
      {
        slug: 'stream-sample',
        title: 'Sample a stream of unknown length',
        lead: 'A reservoir sampler keeps a uniform sample of fixed size, however many items pass through.',
        note: 'Every item seen so far has the same chance of being in the sample. Memory is the sample size, not the stream length.',
        modules: ['sampling', 'prng'],
      },
      {
        slug: 'compare-samples',
        title: 'Test whether two samples differ',
        lead: 'The Mann–Whitney U test compares two independent samples without assuming they are normal.',
        note: 'A small p-value says the samples differ, not by how much, so report a difference such as the medians beside it. Its p-values agree with SciPy to `1e-9`. For a difference in means with roughly normal data, use `welchTTest`. For paired measurements, use `pairedTTest`.',
        modules: ['hypothesis-test'],
      },
    ],
  },
  {
    label: 'Saving and loading',
    guides: [
      {
        slug: 'save-and-load',
        title: 'Save a structure and load it back',
        lead: 'Serialization lives in a `/wire` subpath. It writes versioned bytes and restores the same layout.',
        note: 'With `integrity` set, a corrupted artifact fails with a parse error code instead of loading. Code that never saves a structure never imports the parser.',
        modules: ['bitset'],
      },
    ],
  },
]

export const guides: readonly Guide[] = guideGroups.flatMap((group) => group.guides)

/**
 * Every guide ships two inputs for the same task. The first is short enough to
 * read in one screen and shows the call the task needs. The second keeps the
 * call and feeds it thousands of seeded items, so the reader can see the same
 * code hold at a size they would actually meet.
 */
export interface GuideVariant {
  /** What the tab says, and the only place the two inputs are named. */
  readonly label: string
  /** Appended to the slug for the snippet file and for its key in `run/guides.json`. */
  readonly suffix: string
}

export const guideVariants: readonly GuideVariant[] = [
  { label: 'Few items', suffix: '' },
  { label: 'Thousands of items', suffix: '.scale' },
]

/** The snippet file a variant reads, relative to `src/guides`. */
export function variantFile(slug: string, variant: GuideVariant): string {
  return `${slug}${variant.suffix}.ts`
}

/** The key a variant runs under in `run/guides.json`. */
export function variantRunKey(slug: string, variant: GuideVariant): string {
  return `${slug}${variant.suffix}`
}
