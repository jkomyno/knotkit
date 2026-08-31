# `@knotkit/hash`

[![npm version](https://img.shields.io/npm/v/@knotkit/hash?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/hash)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/hash?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fhash)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fhash&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fhash)

`@knotkit/hash` provides deterministic, non-cryptographic scalar hashing for browsers and Bun. It currently ships seeded
XXH64 with one-shot paths for bytes, strings, unsigned 32-bit integers, and unsigned 64-bit integers, plus an
incremental byte API and a serializable compatibility identity.

Use it for sharding, duplicate-detection fingerprints, hash tables, and probabilistic structures. Do not use it for
passwords, signatures, MACs, secret-derived identifiers, or collision resistance against hostile input.

## Install

```bash
bun add @knotkit/hash
```

## Use

Create one frozen hash value and reuse it across inputs:

```ts
import { xxh64 } from '@knotkit/hash'

const hash = xxh64()
const digest = hash.string('hello')

digest // 0x26c7_827d_889f_6da3n
hash.toHex(digest) // '26c7827d889f6da3'
hash.toBytes(digest) // Uint8Array [0x26, 0xc7, 0x82, 0x7d, 0x88, 0x9f, 0x6d, 0xa3]
```

Pass an unsigned 64-bit `bigint` to select a seed. The default is `0n`:

```ts
const seeded = xxh64(0x0123_4567_89ab_cdefn)

seeded.bytes(Uint8Array.of(1, 2, 3))
seeded.uint32(42)
seeded.uint64(42n)
```

Each input method has an `Into` form for callers that want the two 32-bit digest words written into reusable storage:

```ts
const words = new Uint32Array(2)

hash.stringInto('hello', words)
// words[0] === 0x889f6da3 — low word
// words[1] === 0x26c7827d — high word
```

## Input and output encodings

The named input methods make the byte interpretation part of the public contract:

| Method          | Accepted input              | Bytes hashed                              |
| --------------- | --------------------------- | ----------------------------------------- |
| `bytes(input)`  | `Uint8Array`                | The exact bytes in order                  |
| `string(input)` | JavaScript `string`         | WHATWG `TextEncoder`-compatible UTF-8     |
| `uint32(input)` | Integer in `0..2^32 - 1`    | Four bytes, least-significant byte first  |
| `uint64(input)` | `bigint` in `0n..2^64 - 1n` | Eight bytes, least-significant byte first |

Unpaired UTF-16 surrogates in a string become the UTF-8 encoding of U+FFFD, matching `TextEncoder`. Numeric inputs are
fixed-width, so `uint32(1)` hashes four bytes while `uint64(1n)` hashes eight and normally produces a different digest.

XXH64 returns an unsigned 64-bit `bigint`. `toBytes` returns its conventional eight-byte big-endian representation, and
`toHex` returns the same bytes as 16 lowercase hexadecimal digits. The `Into` methods instead write the low and high
32-bit words at indices 0 and 1; extra words in a larger output array are left unchanged.

## Hash incrementally

`create()` returns an independent mutable state for byte chunks:

```ts
const state = xxh64().create()

state.update(new TextEncoder().encode('hel'))
state.update(new TextEncoder().encode('lo'))
state.digest() // 0x26c7_827d_889f_6da3n
```

Chunk boundaries do not affect the digest. `digest()` returns a `bigint`; `digestInto(words)` writes the same low/high
word representation as the one-shot `Into` methods. Either call finalizes the state exactly once. A later `update`,
`digest`, or `digestInto` throws `STATE_FINALIZED`; create another state to hash another stream.

The state consumes each chunk synchronously and does not retain it, so callers may reuse or mutate a chunk after
`update` returns. It keeps only fixed-size algorithm state and a partial 32-byte stripe, regardless of total input size.

## API and complexity

`xxh64(seed?)` returns `ScalarHash<'xxh64', bigint, bigint>`. The exported `ScalarHash`, `HashState`, and `HashIdentity`
interfaces describe the reusable contract; `HashKind`, `AnyScalarHash`, and `AnyHashIdentity` describe the algorithms
the package can currently dispatch.

| Member                                  | Description                                          | Time |
| --------------------------------------- | ---------------------------------------------------- | ---- |
| `kind`, `version`, `seed`               | Serializable compatibility identity                  | O(1) |
| `bytes(input)`, `string(input)`         | Hash one byte or text value                          | O(n) |
| `uint32(input)`, `uint64(input)`        | Hash one fixed-width unsigned scalar                 | O(1) |
| `bytesInto`, `stringInto`               | Hash into the first two words of caller-owned output | O(n) |
| `uint32Into`, `uint64Into`              | Hash one scalar into caller-owned output             | O(1) |
| `create()`                              | Create an independent incremental byte state         | O(1) |
| `toBytes(digest)`, `toHex(digest)`      | Project an unsigned 64-bit digest                    | O(1) |
| `HashState.update(chunk)`               | Consume one byte chunk                               | O(n) |
| `HashState.digest()`, `digestInto(out)` | Finalize the accumulated input                       | O(1) |

Here `n` is the number of input bytes after UTF-8 encoding. One-shot and incremental hashing use O(1) auxiliary space.
String hashing encodes one Unicode code point at a time rather than allocating a complete UTF-8 copy first.

## Save and restore a hash identity

Persist the algorithm, package version, and seed when another process or a later run must reproduce hashes:

```ts
import { deserializeHashIdentity, hashFromIdentity, serializeHashIdentity, xxh64 } from '@knotkit/hash'

const original = xxh64(7n)
const serialized = serializeHashIdentity(original)
const identity = deserializeHashIdentity(serialized)
const restored = hashFromIdentity(identity)

restored.string('hello') === original.string('hello') // true
```

`serializeHashIdentity` returns the canonical JSON value — a parsed record, not JSON text — with the fixed field order
`kind`, `version`, `seed`; the seed is an unsigned decimal string because JSON cannot represent a 64-bit integer
exactly. Call `JSON.stringify` on it for the canonical text, or embed it directly in a larger payload, which is what
`@knotkit/scalar-sketch` does. `deserializeHashIdentity` accepts `unknown` and requires exactly those fields, a
supported algorithm kind and package version, and a canonical seed in the unsigned 64-bit domain. `hashFromIdentity`
restores the current implementation matching that validated identity.

The identity does not contain a digest, input, or in-progress incremental state. It records only the information needed
to reproduce the same mapping from canonical inputs to digests. Persist it beside any data whose hashes will be
recomputed, because a future incompatible algorithm change must use another version identity rather than silently
changing that mapping.

## Determinism and mutation

The same identity and canonical input bytes produce the same digest in compatible browser and Bun runtimes. The runtime
implementation is pure TypeScript and uses no native or WebAssembly dependency.

One-shot methods do not mutate their inputs. The hash returned by `xxh64` is frozen and reusable; only states returned
by `create()` are mutable. The `Into` methods deliberately mutate the supplied `Uint32Array`. Input validation happens
before a state transition, so a rejected chunk, oversized cumulative input, or invalid output does not finalize or
otherwise change a valid incremental state.

## Errors

Live API failures throw `HashInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying
`packageName: '@knotkit/hash'`, `_tag: 'InvalidInputError'`, and one of the codes in `HASH_INVALID_INPUT_ERROR_CODES`:

| Code              | Thrown when                                                             |
| ----------------- | ----------------------------------------------------------------------- |
| `INVALID_BYTES`   | A one-shot byte input is not a `Uint8Array`                             |
| `INVALID_STRING`  | A text input is not a string                                            |
| `INVALID_UINT32`  | A numeric scalar is not an unsigned 32-bit integer                      |
| `INVALID_UINT64`  | A bigint scalar is outside the unsigned 64-bit domain                   |
| `INVALID_SEED`    | An XXH64 seed is outside the unsigned 64-bit domain                     |
| `INVALID_CHUNK`   | An incremental chunk is not a `Uint8Array`                              |
| `INVALID_OUTPUT`  | Caller-owned output is not a `Uint32Array` with at least two words      |
| `INVALID_DIGEST`  | A value passed to `toBytes` or `toHex` is not an unsigned 64-bit digest |
| `INPUT_TOO_LONG`  | Cumulative input would exceed `Number.MAX_SAFE_INTEGER` bytes           |
| `STATE_FINALIZED` | An incremental state is used after `digest` or `digestInto`             |

Identity decoding failures throw `HashParseError`, a `ParseError` with `_tag: 'ParseError'` and a code from
`HASH_PARSE_ERROR_CODES`: `INVALID_SHAPE`, `UNKNOWN_KIND`, `UNSUPPORTED_VERSION`, or `INVALID_SEED`. `HashErrorCode` and
`HASH_ERROR_CODES` combine the two categories for callers that do not need category-level precision.

## How it works

XXH64 consumes 32-byte stripes into four 64-bit accumulators, merges them, then avalanches the remaining bytes and total
length into the digest. The hot byte kernel represents every 64-bit value as two unsigned 32-bit words and implements
carry, rotation, and low-word multiplication with JavaScript number operations. `bigint` is used only at the seed and
digest boundaries of byte hashing.

This keeps the implementation browser-compatible while matching the official XXH64 vectors. Unit and property tests also
compare byte inputs and seeds against the independently implemented, pinned `xxhash-wasm` package.

## Benchmarks

Run the XXH64 one-shot and incremental byte benchmarks with:

```bash
bun --bun run --filter @knotkit/hash bench
```

These figures are historical. Re-run `bun --bun run --filter @knotkit/hash bench` on the target hardware before using
them for a runtime decision. Every timed body hashes 65,536 aggregate bytes; each number below is the fastest of 200
measured samples, in milliseconds. `xxhash-wasm` 1.1.0 is initialized outside the timed bodies and serves as a
contextual WebAssembly performance ceiling, not a pure-TypeScript runtime competitor.

| One-shot workload | `bytes` | `bytesInto` | `xxhash-wasm h64Raw` |
| ----------------- | ------- | ----------- | -------------------- |
| 8 bytes x 8,192   | 1.499   | 1.184       | 0.205                |
| 1,024 bytes x 64  | 0.083   | 0.081       | 0.005                |
| 65,536 bytes x 1  | 0.065   | 0.065       | 0.004                |

Hashing 65,536 bytes incrementally in 1,024-byte chunks took 0.069 ms through `@knotkit/hash create/update/digest` and
0.008 ms through `xxhash-wasm create64/update/digest`. WebAssembly wins every measured byte workload. The caller-owned
output path helps most when many small values would otherwise produce a `bigint`; for a large byte buffer, the kernel
dominates and the two Knotkit projections are effectively tied.

Results vary by machine and runtime. Re-run the command on the hardware and engine you deploy to.

## References

- [Official xxHash repository and specification](https://github.com/Cyan4973/xxHash), the algorithm authority and source
  of the XXH64 compatibility vectors.
- [`xxhash-wasm` 1.1.0](https://www.npmjs.com/package/xxhash-wasm/v/1.1.0), the pinned independent test oracle and
  contextual benchmark ceiling.

## License

`@knotkit/hash` is available under the [MIT License](./LICENSE).
