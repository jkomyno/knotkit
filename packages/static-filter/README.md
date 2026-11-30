# `knotkit/static-filter`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/static-filter&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fstatic-filter)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/static-filter/)

`knotkit/static-filter` builds an immutable approximate membership filter, once, from a set of `Uint8Array` keys that is
complete before the first query. Every key it was built from answers `true`; any other key answers `true` with a small,
fixed probability. It is a Binary Fuse filter (Graf and Lemire, 2022): about 9 to 10 bits per key for a 0.39%
false-positive rate with 8-bit fingerprints, or 18 to 20 bits for 0.0015% with 16-bit ones, in fewer bytes than a Bloom
filter at the same rate and with three reads per probe.

It belongs where the key set is written once and read many times: beside an immutable SSTable, so a point read skips the
table when the key is certainly absent; over a static index or a release manifest; or in a Worker whose memory cannot
hold the keys themselves. A key set that grows after the first query needs a Bloom filter from
[`knotkit/scalar-sketch`](../scalar-sketch/README.md) instead.

## Install

```bash
npm install knotkit
```

`knotkit/static-filter` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { binaryFuse8StaticFilter } from 'knotkit/static-filter'

const encoder = new TextEncoder()
const keys = ['user:1', 'user:2', 'user:3', 'user:2'].map((key) => encoder.encode(key))

const filter = binaryFuse8StaticFilter(keys, { seed: 42n })

filter.size // 3: the repeated key counts once
filter.mightContain(encoder.encode('user:2')) // true, for every key the filter was built from
filter.mightContain(encoder.encode('user:404')) // false, except for about 1 key in 256
filter.byteLength // 12: one byte per slot
```

The filter keeps no reference to the keys and holds no copy of them, so it cannot list, count, or delete them, and
mutating the caller's arrays afterwards changes no answer. A changed key set builds a new filter.

## Choose an implementation

| Situation                                                                               | Choose                                              |
| --------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Keys are fixed before the first query and a 0.39% false-positive rate is tolerable      | `binaryFuse8StaticFilter`                           |
| Keys are fixed before the first query and the read budget requires a rate near 1/65,536 | `binaryFuse16StaticFilter`                          |
| Keys arrive one at a time after the first query, or partitions merge                    | `*SplitBlockBloomFilter` in `knotkit/scalar-sketch` |
| A false positive is unacceptable                                                        | A plain `Set`                                       |
| The keys themselves must be read back                                                   | `knotkit/sorted-block`                              |

For `q` probes of absent keys, expect about `q / 256` unnecessary reads with 8-bit fingerprints and `q / 65,536` with
16-bit fingerprints. At one million absent probes that is about 3,906 versus 15 reads. The 16-bit filter uses one extra
byte per slot. Use the expected read savings and the available memory to choose.

`STATIC_FILTER_KINDS` lists every `kind` this package ships, and `__STATIC_FILTER_LAYOUTS` maps each to its factory, so
a sweep covers a layout added later without an edit:

```ts
import { STATIC_FILTER_KINDS, __STATIC_FILTER_LAYOUTS } from 'knotkit/static-filter'
import { layoutRows } from 'knotkit/testing'

for (const [kind, create] of layoutRows(STATIC_FILTER_KINDS, __STATIC_FILTER_LAYOUTS)) {
  console.log(kind, create([Uint8Array.of(1), Uint8Array.of(2)]).byteLength)
}
```

## API

`binaryFuse8StaticFilter(keys, options?)` and `binaryFuse16StaticFilter(keys, options?)` return a `StaticFilter`. `keys`
is any iterable of `Uint8Array`, read once; repeated keys are allowed and count once. `options.seed` is an unsigned
64-bit `bigint`, `0n` when omitted, that selects the XXH64 hash of every key and the first construction attempt.

| Member                      | Description                                                                         | Complexity                   |
| --------------------------- | ----------------------------------------------------------------------------------- | ---------------------------- |
| `kind`                      | `'binary-fuse-8'` or `'binary-fuse-16'`                                             | O(1)                         |
| `size`                      | Number of distinct keys the filter was built from                                   | O(1)                         |
| `byteLength`                | Bytes of the fingerprint array, 0 when empty                                        | O(1)                         |
| `fingerprintBits`           | `8` or `16`                                                                         | O(1)                         |
| `falsePositiveRateEstimate` | The theoretical rate `2^-fingerprintBits`, `0` for an empty filter                  | O(1)                         |
| `mightContain(key)`         | `true` for every key the filter was built from; `true` for others at about the rate | O(key length) + 3 slot reads |

The same keys and seed build byte-identical filters in every runtime, whatever order or repetition the keys arrive in.
An empty key set builds a valid filter with no slots whose `mightContain` answers `false`. Construction takes expected
O(n) time after hashing n input keys and O(d) temporary storage for d distinct hashes; across every size from 1 to 300
keys under 20 seeds each, 99.7% of builds peeled on the first attempt and the rest on the second.

## Save and restore

`serializeStaticFilter` writes the seed, the attempt seed that peeled, the key count, the segment geometry, and the
fingerprint array inside a
[`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope) with a producer
version, and `deserializeStaticFilter` validates and restores it, both in O(byte length). They live in the
`knotkit/static-filter/wire` subpath. Pass `{ integrity: true }` to append a CRC-32 section.

```ts
import { binaryFuse16StaticFilter } from 'knotkit/static-filter'
import { deserializeStaticFilter, serializeStaticFilter } from 'knotkit/static-filter/wire'

const filter = binaryFuse16StaticFilter([Uint8Array.of(1), Uint8Array.of(2)])
const bytes = serializeStaticFilter(filter, { integrity: true })
const restored = deserializeStaticFilter(bytes)
// restored.mightContain(Uint8Array.of(1)) is true
```

The decoder checks every invariant a probe relies on before it returns a filter: a 28-byte parameters section, a key
count of at most 2^30, a segment length that is a power of two in `[4, 2^18]`, a segment count length that is a positive
multiple of it, at least one slot per key, a fingerprint section of exactly one or two bytes per slot, an attempt seed
that one of the first 100 attempts under the seed draws, and no slots at all for an empty filter. A payload that breaks
any of them fails with `CORRUPT_FILTER_PAYLOAD`. Fingerprint values cannot be checked without the keys, so a flipped
fingerprint byte decodes; serialize with `{ integrity: true }` to catch that.

## Errors

`StaticFilterInvalidInputError` extends `InvalidInputError` and `StaticFilterParseError` extends `ParseError`, both from
[`knotkit/errors`](../errors/README.md). Their `moduleName` is `'knotkit/static-filter'`; the codes appear in
`STATIC_FILTER_INVALID_INPUT_ERROR_CODES`, `STATIC_FILTER_PARSE_ERROR_CODES`, and `STATIC_FILTER_ERROR_CODES`.

| Code                                                                                                                                                                                                                                                                                           | Class                           | When it is thrown                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `INVALID_KEYS`                                                                                                                                                                                                                                                                                 | `StaticFilterInvalidInputError` | `keys` is not iterable                                                                               |
| `INVALID_KEY`                                                                                                                                                                                                                                                                                  | `StaticFilterInvalidInputError` | A key, or a `mightContain` probe, is not a `Uint8Array`                                              |
| `INVALID_SEED`                                                                                                                                                                                                                                                                                 | `StaticFilterInvalidInputError` | `seed` is not a `bigint` in `[0, 2^64)`                                                              |
| `CONSTRUCTION_FAILED`                                                                                                                                                                                                                                                                          | `StaticFilterInvalidInputError` | 100 attempts all fail to peel, which distinct key hashes do not reach in practice                    |
| `MAX_CAPACITY_EXCEEDED`                                                                                                                                                                                                                                                                        | `StaticFilterInvalidInputError` | More than 2^30 distinct keys, or the runtime refuses the allocation                                  |
| `FOREIGN_STATIC_FILTER`                                                                                                                                                                                                                                                                        | `StaticFilterInvalidInputError` | `serializeStaticFilter` receives an object this package did not build                                |
| `INVALID_PACKAGE_HEADER` / `UNKNOWN_KIND`                                                                                                                                                                                                                                                      | `StaticFilterParseError`        | The artifact header is not eight bytes with a zero reserved byte, or names a kind this release lacks |
| `CORRUPT_FILTER_PAYLOAD`                                                                                                                                                                                                                                                                       | `StaticFilterParseError`        | The parameters or fingerprints break a rule the decoder checks                                       |
| `INVALID_MAGIC` / `UNSUPPORTED_ENVELOPE_VERSION` / `UNSUPPORTED_PAYLOAD_VERSION` / `INVALID_SECTION_GEOMETRY` / `NONZERO_PADDING` / `MISALIGNED_SECTION` / `TRUNCATED_PAYLOAD` / `INVALID_CODEC_RESULT` / `DECODE_BUDGET_EXCEEDED` / `UNSTABLE_BUFFER` / `WRONG_FORMAT` / `INTEGRITY_MISMATCH` | `StaticFilterParseError`        | The `knotkit/wire` envelope rejects the bytes                                                        |

## Performance

On an Apple M1 Pro with Bun 1.4.4, over 24-byte object keys, each figure the mean of 30 samples. The Bloom baseline is
`bytesSplitBlockBloomFilter` from `knotkit/scalar-sketch`, sized with `expectedEntries` equal to the key count and
`targetFalsePositiveProbability` equal to the Binary Fuse filter's rate, 2^-8 or 2^-16. Probes are 10,000 keys, all
present or all absent.

| Workload                           | `binary-fuse-8` | Bloom, 2^-8 | `binary-fuse-16` | Bloom, 2^-16 |
| ---------------------------------- | --------------- | ----------- | ---------------- | ------------ |
| Bytes, 10,000 keys                 | 12,800          | 16,384      | 25,600           | 65,536       |
| Bytes, 50,000 keys                 | 61,440          | 131,072     | 122,880          | 262,144      |
| Build, 10,000 keys                 | 5.86 ms         | 4.34 ms     | 5.79 ms          | 4.36 ms      |
| Build, 50,000 keys                 | 29.9 ms         | 21.5 ms     | 29.4 ms          | 21.8 ms      |
| 10,000 present probes, 50,000 keys | 4.85 ms         | 3.95 ms     | 4.88 ms          | 4.06 ms      |
| 10,000 absent probes, 50,000 keys  | 4.34 ms         | 3.60 ms     | 4.43 ms          | 3.64 ms      |

At 10,000 keys `binary-fuse-8` holds 22% fewer bytes than the Bloom filter at its rate and `binary-fuse-16` 61% fewer;
at 50,000 keys, where the Bloom filter's block count rounds up to the next power of two, the savings are 53% and 53%.
The serialized artifact adds 80 bytes of envelope and parameters. Over 10,000 present keys and 50,000 absent ones under
seeds 0 to 4, `binary-fuse-8` admitted 171 to 210 false positives (0.34% to 0.42%) and `binary-fuse-16` 0 to 2 (at most
0.004%).

The price is time. A build is about 1.4 times the Bloom filter's, because the keys are hashed, deduplicated, and peeled
rather than streamed into blocks, and a probe is about 1.2 times, because the 64-bit mixing that places three slots runs
as 32-bit arithmetic. Most of either cost is the XXH64 hash of the key, which the two filters share.

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/static-filter` to
reproduce them. [Benchmark suite](./__tests__/bench/static-filter.bench.ts)

## How it works

```text
slots          segmentCountLength + 2 * segmentLength fingerprints, in power-of-two segments
key            h = murmur64(xxh64(seed, key) + attemptSeed)
probes         s0 = floor(h * segmentCountLength / 2^64)
               s1 = (s0 + segmentLength) XOR (bits 18..35 of h, within the segment)
               s2 = (s0 + 2 * segmentLength) XOR (bits 0..17 of h, within the segment)
answer         fingerprint(h) == slot[s0] XOR slot[s1] XOR slot[s2], fingerprint(h) = low bits of h XOR (h >> 32)
```

Each key owns three slots in three adjacent segments, and construction assigns fingerprints so the three XOR to the
key's own fingerprint. It finds that assignment by peeling: a slot that only one key touches can be set last for that
key, so construction repeatedly removes such a key from its other two slots, which may leave another slot with one key.
When every key peels, fingerprints are assigned in reverse peel order. A key set that does not peel, which the slot
count makes rare, retries under the next SplitMix64 attempt seed. Segment length and slot count follow the reference
implementation: segments of `2^floor(ln n / ln 3.33 + 2.25)` slots, and about `1.125 n` slots for large `n`, more for
small sets so that tiny filters still peel. An absent key passes only if its fingerprint happens to equal the XOR of
three unrelated slots, which happens with probability `2^-fingerprintBits`.

### Formal verification

Run `bun run check:structures static-filter`. The [TLA+ model](../../verification/models/StaticFilter.tla) holds the set
of keys a history handed to the builder and allows exactly what the contract does. `size` counts distinct keys, every
stored key answers `true`, an empty filter answers `false` for every key, and any other answer is a permitted false
positive. The [replay](../../verification/static-filter.mjs) builds both layouts under seeds `0n` and `2^64 - 1` and
probes each key group, including two groups no history inserts. An empty filter must also report a zero false-positive
rate and zero bytes. Rebuilding from the same keys reversed, deduplicated, or both must serialize to the same bytes.

One scenario hands seven single keys to the builder, among them the empty key, `[0]` and `[0, 0]`, through depth five:
3,906 histories per layout. The other hands groups of 200 two-byte keys that overlap their neighbors by 100, so a build
reaches 600 distinct keys and every repeat is a duplicate, through depth four: 781 histories per layout.

In a scratch change, each of these failed: deduplication that keeps repeated hashes, after the same key twice, when
construction can no longer peel; a probe that XORs two slots instead of three, after one key; and an empty filter that
answers `true`, in the initial state.

## References

- Thomas Mueller Graf and Daniel Lemire,
  [Binary Fuse Filters: Fast and Smaller Than Xor Filters](https://arxiv.org/abs/2201.01174), ACM Journal of
  Experimental Algorithmics 27, 2022.
- [FastFilter/xor_singleheader](https://github.com/FastFilter/xor_singleheader), the reference C implementation whose
  sizing, hashing, and peeling this package follows.

## License

`knotkit/static-filter` is available under the [MIT License](../LICENSE).
