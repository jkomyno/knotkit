# `knotkit/cache`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/cache&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fcache)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/cache/)

`knotkit/cache` keeps an in-memory key-value store within a fixed bound, counted in entries or in total weight, and
evicts entries under a policy you choose by the shape of your traffic. Three policies share one `Cache<K, V>` contract:
least-recently-used, SIEVE, and S3-FIFO (Simple, Scalable caching with three Static FIFO queues). Every policy accepts
the same options, including optional per-cache expiry against a clock you inject, so changing policy means changing one
factory name. When none of the three fits, `customCache` runs an eviction order you write over the same contract.

## Install

```bash
npm install knotkit
```

`knotkit/cache` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { sieveCache } from 'knotkit/cache'

const cache = sieveCache<string, number>({ capacity: 2 })

cache.set('a', 1) // []
cache.set('b', 2) // []
cache.get('a') // 1, counts as a use
cache.set('c', 3) // [{ key: 'b', value: 2 }], the entries evicted to make room
cache.peek('b') // undefined
```

`set` returns the entries it evicted for capacity, in eviction order, so a caller that must flush or log them needs no
callback. The key just set is never in that list. `undefined` is not a storable value, so `get` returning `undefined`
always means the key is absent or expired.

Bound the total weight instead of the entry count by passing `weigh`, and expire entries by passing `timeToLive` with a
`clock`:

```ts
import { leastRecentlyUsedCache } from 'knotkit/cache'

let now = 0
const responses = leastRecentlyUsedCache<string, Uint8Array>({
  capacity: 1_000_000, // bytes
  weigh: (_key, value) => value.byteLength,
  timeToLive: 60_000, // milliseconds of the clock below
  clock: () => now,
})

responses.set('/a', new Uint8Array(400_000))
now = 60_000
responses.get('/a') // undefined, its age has reached timeToLive
```

Nothing in the cache reads the time on its own, so a test replays expiry by moving the clock it passed in.

### Share concurrent lookups

Wrap a cache with `asyncCache` when several callers can request the same missing key before the first load finishes.

```ts
import { asyncCache, sieveCache } from 'knotkit/cache'

const cache = asyncCache(sieveCache<string, string>({ capacity: 2 }))
let loadCalls = 0

const search = (query: string) => {
  loadCalls += 1
  return Promise.resolve(`Results for ${query}`)
}

const results = await Promise.all([cache.getOrCompute('heap', search), cache.getOrCompute('heap', search)])

console.log(results) // ['Results for heap', 'Results for heap']
console.log(loadCalls) // 1
```

### Demo

Compare how eviction policies handle a scan that competes with the keys you reuse.

Run `bun run demo:cache` from the repository root to change the length of a one-off scan.

![On the fixed scan trace, SIEVE reaches the 41.7% hit ceiling at six entries, least recently used and S3-FIFO at 24, and custom FIFO never.](./figures/eviction-scan-trace.png)

This synthetic trace repeatedly reads four hot keys alongside scans of fresh keys. At eight entries, SIEVE hits 41.7% of
requests and least recently used hits 27.4%. From 24 entries up, those curves coincide with S3-FIFO. The dashed ceiling
is the best any policy can do on this trace: every repeat hits and every first request misses. Replay your own access
trace before choosing. [Policy guide](#choose-an-implementation)

## Choose an implementation

Pick the policy by the traffic the cache will see. Every claim below resolves to a pinned count in
`__tests__/unit/hit-ratio.test.ts`, which replays seeded traces read-through: `get` each key, `set` it on a miss.

| Traffic                                                                                                      | Choose                   |
| ------------------------------------------------------------------------------------------------------------ | ------------------------ |
| Recently read keys are the ones read next, and eviction must follow strict recency order                     | `leastRecentlyUsedCache` |
| A minority of keys takes most reads, and the repeatedly read keys leave more than one slot free for a scan   | `sieveCache`             |
| One-pass scans or keys requested once are common, and the repeatedly read keys fit in 90 percent of capacity | `s3FifoCache`            |
| Eviction must follow a fact none of the three reads, such as recompute cost or a priority you assign         | `customCache`            |

Hits on the pinned traces, where more is better. Zipf traffic is 100,000 requests over 10,000 keys into a cache of 500
entries, seed `0x5eed`. The one-hit trace sends 30 percent of 20,000 requests to 50 hot keys and every other request to
a key never requested again, into a cache of 100 entries. The scans warm a hot set with three read rounds, then request
unique keys never repeated.

| Trace                                                        | `least-recently-used` | `sieve` | `s3-fifo` |
| ------------------------------------------------------------ | --------------------: | ------: | --------: |
| Zipf, exponent 0.8 (hits)                                    |                33,082 |  42,334 |    42,893 |
| Zipf, exponent 1.0 (hits)                                    |                58,555 |  66,127 |    65,975 |
| One-hit keys around 50 hot keys (hits)                       |                 2,798 |   5,825 |     5,696 |
| Same trace, hot keys still resident of 50                    |                    19 |      50 |        50 |
| 9 hot keys, then 100 unique keys, capacity 10 (hot kept)     |                     0 |       0 |         9 |
| 90 hot keys, then 1,000 unique keys, capacity 100 (hot kept) |                     0 |      90 |        90 |

What the table supports:

- On skewed traffic, `sieve` and `s3-fifo` both beat `least-recently-used`. `s3-fifo` leads on Zipf 0.8 by 559 hits and
  `sieve` leads on Zipf 1.0 by 152 hits, so skew alone does not separate them.
- A scan does not always cost `sieve` its hot set. Its hand clears the hot keys' visited bits once, then chases the
  scanned keys toward the newest end and evicts them. It keeps 90 of 90 hot keys at capacity 100 and loses all 9 when
  they fill all but one slot of capacity 10.
- `s3-fifo` keeps a hot set that fits its main queue, 90 percent of capacity, through a scan, because scanned keys die
  in the probationary queue. In the capacity-10 scan it keeps all 9 where the other two keep none.
- `least-recently-used` loses the hot set in both scans, and keeps 19 of 50 hot keys on the one-hit trace, because every
  new key pushes out the oldest key regardless of how often that key was read.

`CACHE_KINDS` lists every built-in `kind`, and `__CACHE_LAYOUTS` maps each kind to its factory, so a sweep covers a
policy added later without an edit. `customCache` reports `kind: 'custom'` and sits in its own pair,
`CUSTOM_CACHE_KINDS` and `__CUSTOM_CACHE_LAYOUTS`, because it also needs a `policy` and so cannot be built from the
shared options alone:

```ts
import { __CACHE_LAYOUTS } from 'knotkit/cache'

for (const [kind, create] of Object.entries(__CACHE_LAYOUTS)) {
  console.log(kind, create<string, number>({ capacity: 100 }).size)
}
```

## API

`leastRecentlyUsedCache<K, V>(options)`, `sieveCache<K, V>(options)`, and `s3FifoCache<K, V>(options)` return
`Cache<K, V>`. They share one options record:

| Option       | Description                                                                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `capacity`   | The bound. Without `weigh`, a positive safe integer counting entries. With `weigh`, any positive finite number bounding total weight                        |
| `weigh`      | `(key, value) => number`, a positive finite weight no larger than `capacity`, called once per `set` before the cache changes. Omitted, every entry weighs 1 |
| `timeToLive` | Milliseconds of `clock` an entry stays readable after its `set`. Requires `clock`                                                                           |
| `clock`      | `() => number`, the time source for `timeToLive`, in any millisecond scale where only differences matter                                                    |
| `trace`      | An array (anything with `push`) that receives `{ kind, key }` for each `hit`, `miss`, `insert`, `update`, `evict`, `delete`, and `expire`, in order         |

| Member                              | Description                                                                                                 | Complexity                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `kind`                              | `'least-recently-used'`, `'sieve'`, `'s3-fifo'`, or `'custom'`                                              | O(1)                             |
| `size`                              | Entries held, including expired entries nothing has touched yet                                             | O(1)                             |
| `totalWeight`                       | Summed weight of the entries held. Equals `size` without `weigh`                                            | O(1)                             |
| `get(key)`                          | The value, counted as a use, or `undefined` when absent or expired                                          | O(1) average                     |
| `peek(key)`                         | The value without counting as a use, or `undefined`                                                         | O(1) average                     |
| `has(key)`                          | Whether the key holds an unexpired value. Never counts as a use                                             | O(1) average                     |
| `set(key, value)`                   | Stores the value, replacing any old one, and returns the entries evicted for capacity                       | O(1) amortized per entry evicted |
| `delete(key)`                       | Removes the key. Returns `true` only when an unexpired entry was removed                                    | O(1) average                     |
| `clear()`                           | Removes every entry, including the keys S3-FIFO remembers after evicting them                               | O(n)                             |
| `deleteExpired()`                   | Removes every expired entry and returns how many it removed                                                 | O(n)                             |
| `keys()` / `values()` / `entries()` | Lazily iterate every unexpired entry once, in an order the policy defines and the contract does not promise | O(1) per step, O(n) total        |

Keys compare with `SameValueZero`, as `Map` keys do. `set` on a key already held replaces its value and weight and
counts as a use. An entry walk does not visit entries written after it started. `set` is the only member that evicts,
and it evicts before it stores, so it never evicts the key it is writing. `get` records a use for the eviction policy.
`get`, `peek`, and `has` remove the requested entry if it has expired. Iterators skip expired entries. Do not share one
instance across threads.

Weighted capacity is checked against the exact sum of the binary floating-point numbers `weigh` returns, without a
rounding tolerance. `totalWeight` reports that sum rounded to the nearest representable number; removing or replacing a
large entry still preserves the contributions of small entries. Decimal fractions can exceed a decimal-looking bound:
weights `0.1` and `0.2` do not fit together at capacity `0.3`. Use integer units when a decimal budget must be exact.

`trace` makes a run replayable. A `get` reports `hit` or `miss`, `set` reports its evictions and expirations before
`insert` or `update`, and deleting a live key reports `delete`. Removing an expired key reports `expire`, including from
`peek` and `has`. `clear` is silent. The type is `CacheTraceEvent<K>`. With no trace sink, the cache allocates no event
objects.

### Async cache

`asyncCache<K, V>(cache)` returns an `AsyncCache<K, V>` over the supplied `Cache<K, V>`.

| Member                    | Result                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `getOrCompute(key, load)` | Read a cached value or call `load(key)` once for concurrent requests. Returns a `Promise<V>`. |
| `peek(key)`               | Read a settled value without counting it as a use. Returns `undefined` on a miss.             |
| `delete(key)`             | Remove a cached value and invalidate a pending load. Returns `true` if either was present.    |
| `clear()`                 | Remove all cached values and invalidate all pending loads.                                    |

On a miss, `getOrCompute` registers the pending load and calls the loader before returning. Later callers for the same
key share that load. The per-call loader can close over a structured request, as in
`cache.getOrCompute(searchKey(request), () => search(request))`.

A loader error reaches every caller sharing the load, and the next lookup can retry. If a loaded value exceeds the
backing cache's capacity, callers receive the value uncached. Other backing-cache errors reject the promise. See the
backing policy for the effects of a throwing callback.

Use the wrapper for invalidation. After `delete` or `clear`, the next lookup starts a fresh load. Original callers still
receive their own load's outcome, and its result stays out of the cache. Backing cache callbacks should finish before
calling the wrapper again. A loader must avoid awaiting a lookup that depends on its own completion.

Capacity and expiry apply to settled values. A value's lifetime starts when the backing cache stores it. The wrapper
keeps one pending entry per loading key. Lookups and per-key invalidation add expected O(1) work to the backing
operations. Clearing also discards the pending entries.

### Bring your own policy

`customCache<K, V>(options)` takes the options above plus `policy`, a function from the validated `capacity` to a
`CacheEvictionPolicy<K>`. It is called once per cache. The cache keeps owning entries, weights, expiry, validation, and
iteration; the policy sees keys only and decides the order they leave in. This one evicts the key read fewest times,
ties going to the oldest:

```ts
import { type CacheEvictionPolicy, customCache } from 'knotkit/cache'

function leastFrequentlyUsed<K>(): CacheEvictionPolicy<K> {
  // A Map iterates in insertion order, and updating a count keeps a key's place, so ties go to the oldest key.
  const reads = new Map<K, number>()

  return {
    added: (key) => void reads.set(key, 0),
    used: (key) => void reads.set(key, (reads.get(key) ?? 0) + 1),
    deleted: (key) => void reads.delete(key),
    chooseVictim: ({ protectedKey, isExpired }) => {
      let victim: K | undefined
      let fewest = Number.POSITIVE_INFINITY

      for (const [key, count] of reads) {
        if (key === protectedKey) continue
        if (isExpired(key)) return key
        if (count < fewest) [victim, fewest] = [key, count]
      }

      return victim!
    },
    clear: () => reads.clear(),
  }
}

const cache = customCache<string, number>({ capacity: 2, policy: leastFrequentlyUsed })
cache.set('a', 1)
cache.set('b', 2)
cache.get('a')
cache.get('a')
cache.get('b')
cache.set('c', 3) // [{ key: 'b', value: 2 }]
```

| Callback                | Called when                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| `added(key)`            | `set` stored a key the cache did not hold                                                             |
| `used(key)`             | `get` found the key, or `set` replaced its value. A replacement counts as a use                       |
| `deleted(key)`          | The key left for any reason but `clear`: `delete`, eviction, or an expired entry being dropped        |
| `chooseVictim(context)` | `set` needs room. Return a resident key other than `context.protectedKey`; `deleted` follows for it   |
| `clear()`, optional     | `clear` ran. No `deleted` is reported per key, so a policy that keeps per-key state must implement it |

`context.protectedKey` is the key being set when the cache already holds it, and `undefined` otherwise.
`context.isExpired(key)` says whether a resident key has expired by the clock reading of that `set`; an expired victim
is dropped without being reported, so returning one first spares a live entry. `peek` and `has` never report a use; like
every read, they report `deleted` when they drop an entry they find expired. A custom cache keeps no ghosts of evicted
keys.

The cache enforces two rules on the policy:

- **Validated victims.** The answer of `chooseVictim` is checked before anything is removed for it. A key the cache does
  not hold, or the key being set, throws `INVALID_VICTIM`, and the first eviction of a `set` leaves the cache unchanged.
- **No reentrancy.** While any callback runs, calling the same cache's `get`, `peek`, `has`, `set`, `delete`,
  `deleteExpired`, `clear`, `keys`, `values`, or `entries`, or stepping one of their walks, throws `REENTRANT_POLICY`.
  Reading `size` and `totalWeight` is allowed.

An error a callback throws propagates out of the member that called it, and the cache stays usable. What it leaves
behind depends on the callback:

- `chooseVictim` throwing leaves the cache unchanged when it happens on the first eviction of a `set`. When one heavy
  write evicts several entries, the evictions already made stand and were reported to `deleted`; the new value is not
  stored. Either way, an expired entry of the key being set may already have been dropped, which no read could tell.
- `deleted` throwing leaves that key in the cache.
- `added` and `used` run after the write or read they report, so the value is already stored and counted.
- `clear` throwing leaves every entry in place.

## Errors

`CacheInvalidInputError` from [`knotkit/errors`](https://www.npmjs.com/package/knotkit) carries
`moduleName: 'knotkit/cache'`, the `_tag` `'InvalidInputError'`, and a `code` from `CACHE_INVALID_INPUT_ERROR_CODES`.
`CACHE_ERROR_CODES` and `CacheErrorCode` are derived from that list. Value, weight, and clock checks run before a write.
For errors during an eviction policy callback, see [Bring your own policy](#bring-your-own-policy).

```ts
import { CacheInvalidInputError, sieveCache } from 'knotkit/cache'
import { isInvalidInputError } from 'knotkit/errors'

const cache = sieveCache<string, number>({ capacity: 10, weigh: (_key, value) => value })

try {
  cache.set('big', 11)
} catch (error) {
  if (isInvalidInputError(error)) {
    // error.code === 'ENTRY_TOO_HEAVY'
  }
}
```

| Class                    | Code                    | Raised when                                                                                  |
| ------------------------ | ----------------------- | -------------------------------------------------------------------------------------------- |
| `CacheInvalidInputError` | `INVALID_CAPACITY`      | `capacity` is not a positive safe integer, or with `weigh` not a positive finite number      |
| `CacheInvalidInputError` | `INVALID_WEIGHT`        | `weigh` returns anything but a positive finite number                                        |
| `CacheInvalidInputError` | `ENTRY_TOO_HEAVY`       | One entry's weight is larger than `capacity`; nothing is removed                             |
| `CacheInvalidInputError` | `INVALID_VALUE`         | `set` is given `undefined`                                                                   |
| `CacheInvalidInputError` | `INVALID_TIME_TO_LIVE`  | `timeToLive` is not a positive finite number                                                 |
| `CacheInvalidInputError` | `MISSING_CLOCK`         | `timeToLive` is given without `clock`                                                        |
| `CacheInvalidInputError` | `INVALID_CLOCK_READING` | `clock` returns a non-finite number                                                          |
| `CacheInvalidInputError` | `INVALID_VICTIM`        | A custom policy's `chooseVictim` returns a key the cache does not hold, or the key being set |
| `CacheInvalidInputError` | `REENTRANT_POLICY`      | A custom policy's callback calls back into its own cache                                     |

## Performance

These figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
from `packages/cache` on the target hardware before using them for a runtime decision. The benchmark replays one seeded
trace read-through against a fresh cache of capacity 1,000, so each row includes construction. Each number is the mean
over 50 samples, in milliseconds per replay. The baseline is a `Map` kept in recency order by deleting and reinserting a
key on every use.

Measured on an Apple M1 Pro, macOS 14.4.1, arm64, Bun 1.4.0 running Vitest.

| Trace                                                    | `least-recently-used` | `sieve` | `s3-fifo` | Naive `Map` |
| -------------------------------------------------------- | --------------------: | ------: | --------: | ----------: |
| Zipf, 50,000 requests over 10,000 keys                   |                  9.46 |    8.46 |     11.14 |        8.36 |
| Scan, 900 hot keys read 3 times, then 20,000 unique keys |                  6.87 |    6.59 |      9.74 |       10.24 |

The table reports throughput and makes no speed claim: no policy beats the naive `Map` on the Zipf trace, and the
policies earn their cost in hit ratio at bounded size, which the hit counts above measure.

A custom policy is slower than the built-ins, by design. Every member goes through one more call and a flag check, every
callback runs inside a `try`/`finally`, each eviction looks its victim up once more to validate it, and the policy keeps
its order in caller objects rather than in the slot store's typed arrays. The bench replays the same traces through
`customCache` with a `Map`-based least-recently-used policy, the one in `__tests__/unit/helpers/policies.ts`. Measured
in one run on the hardware above, in milliseconds per replay:

| Trace                                                    | `least-recently-used` | `custom`, least-recently-used policy |
| -------------------------------------------------------- | --------------------: | -----------------------------------: |
| Zipf, 50,000 requests over 10,000 keys                   |                  4.56 |                                10.49 |
| Scan, 900 hot keys read 3 times, then 20,000 unique keys |                  3.21 |                                12.07 |

Here the custom policy costs 2.3 times the built-in on Zipf and 3.8 times on the scan, where nearly every request
evicts. A policy whose `chooseVictim` scans its keys, like the least-frequently-used example above, adds O(n) per
eviction on top.

The [async cache benchmark](./__tests__/bench/async-cache.bench.ts) compares same-key lookup bursts with `lru-cache`
under the same capacity.

### Formal verification

The [async cache model](../../verification/models/AsyncCache.tla) checks load counts and cached results for one key
through five operations. It includes repeated lookups, deletion, clearing, successful results that exceed capacity,
failure, and settlement in either order.

## How it works

All three built-in policies run over one slot store: a `Map` from key to slot, plain arrays for keys and values,
typed-array columns for list links, state, use counts, weight, and expiry, and a free list that reuses slots. A shared
kernel implements reads, `set`, `delete`, iteration, expiry, and weights once; each policy supplies only how a new entry
attaches, what a hit does, and which entry leaves.

- **Least-recently-used** keeps one list in recency order. A use moves the entry to the front and eviction takes the
  back.
- **SIEVE** (Zhang et al., NSDI '24) keeps entries in insertion order with a visited bit that `get` sets. A hand walks
  from the oldest entry toward the newest, clears visited bits, and evicts the first entry whose bit is clear. It stays
  where it stopped, and new entries never move older ones.
- **S3-FIFO** (Yang et al., SOSP '23, section 4.1 and Algorithm 1) keeps a probationary queue of a tenth of capacity, a
  main queue, and a ghost queue of keys recently evicted from the probationary queue. An entry read more than once in
  the probationary queue moves to the main queue; any other leaves, and a key set again while its ghost is held enters
  the main queue directly. Use counts saturate at 3. These constants are fixed, so `kind: 's3-fifo'` means one thing.

A custom policy runs over the same kernel through an adapter that turns the kernel's slot-level hooks into the key-level
callbacks above. It translates a slot to its key before every callback and a returned key back to its slot, validating
it, so the policy never sees a slot index or the store. The adapter holds the one flag that rejects reentrant calls,
which is why the built-in policies never check it.

`set` evicts before it stores, until the new entry fits, and never evicts the key it is writing. An expired entry the
policy reaches is dropped first and is not reported as an eviction.

Expiry is lazy: nothing runs on a timer. An expired entry is dropped when something touches it, when a policy needs its
room, or when `deleteExpired()` runs, so `size` and `totalWeight` still count expired entries nothing has touched. The
store keeps the latest `set` reading and compares elapsed time with `timeToLive`, avoiding a rounded absolute deadline
that could expire an entry before time advances.

Weight sums stay in number arithmetic while every contribution and the sum are safe integers. Fractional or larger
weights use exact integer multiples of the smallest positive number internally, including S3-FIFO's probationary queue,
so summation order cannot change a capacity decision. This adds bookkeeping cost to weighted workloads; the throughput
measurements above use entry counts.

Under `weigh`, S3-FIFO measures the probationary share in weight, and its ghost queue holds as many keys as the main
queue holds entries rather than a share of `capacity`. That deviates from the unit-size paper so that ghost memory
follows resident entries however small they are. A ghost keeps its key reachable after eviction, so large keys stay
alive until the ghost leaves.

## References

- [SIEVE is Simpler than LRU: an Efficient Turn-Key Eviction Algorithm for Web Caches](https://www.usenix.org/conference/nsdi24/presentation/zhang-yazhuo),
  Zhang et al., NSDI '24.
- [FIFO queues are all you need for cache eviction](https://dl.acm.org/doi/10.1145/3600006.3613147), Yang et al., SOSP
  '23, which introduces S3-FIFO.

## License

`knotkit/cache` is available under the [MIT License](../LICENSE).
