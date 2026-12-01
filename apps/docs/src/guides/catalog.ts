/**
 * The guides: one task and a checked example each. This list is the one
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
  /** An Astro demo that runs the example on the page. Omit for the editable guide runner. */
  readonly component?: string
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
        note: 'The p-value measures evidence against equal distributions. Report a descriptive difference, such as the change in median latency, beside it. Pinned p-value fixtures agree with SciPy 1.15.3 to a relative tolerance of `1e-9`. Use `welchTTest` to compare means with roughly normal data, or `pairedTTest` for paired measurements.',
        modules: ['hypothesis-test'],
      },
    ],
  },
  {
    label: 'Saving and loading',
    guides: [
      {
        slug: 'sorted-shards',
        title: 'Read a key range from saved shards',
        lead: 'Merge sorted event shards into one binary block and read a key range after restoring it.',
        note: `The range from 20 up to 40 returns IDs 23 and 31. The restored block reports the same \`restart-point\` kind. The block accepts strictly ascending keys. Try changing ID 23 in the second shard to 17 and rerun to see it reject the duplicate.

Switch to **Thousands of items** to compare the default restart interval with an interval of 1, which stores every key in full. The default uses fewer bytes on this fixture. A seek may decode more keys between restart points.

Each toy shard owns distinct IDs. In a store with overlapping runs, resolve versions before building a block. [LSM compaction](/problems/lsm-compaction/) compares two policies over a full update trace.`,
        modules: ['sorted-block', 'sorted-merge', 'key-encoding', 'heap'],
      },
      {
        slug: 'save-and-load',
        title: 'Save a structure and load it back',
        lead: 'Serialization lives in a `/wire` subpath. It writes versioned bytes and restores the same layout.',
        note: 'With `integrity` set, a corrupted artifact fails with a parse error code instead of loading. Code that never saves a structure never imports the parser.',
        modules: ['bitset'],
      },
    ],
  },
  {
    label: 'Integrations',
    guides: [
      {
        slug: 'hybrid-docs-search',
        title: 'Build hybrid search for your docs',
        lead: 'Search Knotkit’s module docs by API name or by describing what you need.',
        note: `## Try your own query

Type a task you’re working on or a function name, then press **Search**. Compare the results under **Keyword**, **Semantic**, and **Hybrid**. Keyword results appear while a worker loads the embedding model for the first custom query. The worker encodes your text in your browser and reuses the model for later searches.

Use **API name** to find \`compressedSparseRowGraph\`. Try **Customer quotas** to find the rate-limit module by meaning. **Sample a stream** shows a query where both methods put the same module first.

## Run the TypeScript

Knotkit builds the keyword index once. NumPyTS multiplies the document matrix by the query vector to score every document. With unit-length embeddings, the dot product is cosine similarity. [Reciprocal rank fusion](https://cormack.uwaterloo.ca/cormack/cormacksigir09-rrf.pdf) combines the first ten hits from each method. A document gets more credit for appearing higher in either list.

Install [Knotkit](/getting-started/#install) and \`numpy-ts@1.8.0\`. Pass documents and query vectors produced by the same embedding model.

The demo bundles [BGE-small embeddings](https://huggingface.co/BAAI/bge-small-en-v1.5) for the module summaries and example queries. The first custom search downloads the 34 MB model and the WebAssembly runtime. The fixture generator at \`apps/docs/scripts/embed-hybrid-search.py\` records the model revision and reads the module summaries and API names from the capability catalog.`,
        modules: ['term-index'],
        component: 'HybridDocsDemo',
      },
      {
        slug: 'effect-rate-limit',
        title: 'Rate-limit an Effect endpoint',
        lead: 'Give each API client a request budget and return HTTP 429 with a retry time.',
        note: `## Try a burst

1. Click **Send 5 requests** at time zero. The first three return \`200\`. The next two return \`429\` with \`Retry-After: 5\`.
2. Enter another client ID and click **Send request**. That client still has its own budget.
3. Return to the first client, click **Advance 5 seconds**, and send again. The demo uses a manual clock so you can try a new window immediately.

## Run the TypeScript

Install [Knotkit](/getting-started/#install) and \`effect@4.1.7\`. Call \`rateLimitedHandler(handle)\` once at startup. Pass the returned handler an authenticated client ID for each request.

The admission check takes one unit when the Effect runs. A rejection enters the [typed error channel](https://effect.website/docs/v4/error-management/expected-errors). At the HTTP boundary, \`Effect.matchEffect\` calls your handler for accepted requests and turns quota denials into [HTTP 429](https://www.rfc-editor.org/rfc/rfc6585.html#section-4). Round Knotkit's millisecond delay up to whole seconds for [Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after). Errors from your handler still reach its caller.

The table is bounded and lives in one process. When all slots are busy, a new client receives \`503\`. A quota shared across service replicas needs shared state. See [the rate-limit module](/modules/rate-limit/) for other meter choices.`,
        modules: ['rate-limit'],
        component: 'EffectRateLimitDemo',
      },
    ],
  },
]

export const firstGuide = 'sorted-shards'

export const guides: readonly Guide[] = guideGroups.flatMap((group) => group.guides)
export const runnerGuides: readonly Guide[] = guides.filter(({ component }) => component === undefined)

/**
 * Each editable guide ships two inputs for the same task. The first is short enough to
 * read in one screen and shows the call the task needs. The second keeps the
 * call and feeds it thousands of items, so the reader can see the same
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
