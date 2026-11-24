# `knotkit/cas`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/cas&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fcas)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/cas/)

`knotkit/cas` turns a [`knotkit/wire`](https://www.npmjs.com/package/knotkit) envelope into a content address and stores
it through a backend you inject. Two identical artifacts become one stored copy, a read re-hashes what it found before
decoding it, and the address is portable to any process that shares your hash.

Use it when artifacts must be deduplicated, when storage is remote or shared, or when a reader must be able to prove
that the bytes it received are the content its key names.

## Install

```bash
npm install knotkit
```

`knotkit/cas` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun. It builds on `knotkit/errors` and
`knotkit/wire`, which ship in the same package; the hash and the backend are yours to supply.

## Use

```ts
import { contentAddressedStore } from 'knotkit/cas'
import { xxh64 } from 'knotkit/hash'

const blobs = new Map<string, Uint8Array>()
const hasher = xxh64()

const store = contentAddressedStore({
  // Any object with has/get/set works: a Map, S3 client, or fetch-backed store.
  backend: {
    has: async (address) => blobs.has(address),
    get: async (address) => blobs.get(address),
    set: async (address, bytes) => void blobs.set(address, bytes),
  },
  // Injected, so the address can be reproduced by every reader that shares it.
  hash: (bytes) => hasher.encodeHex(hasher.bytes(bytes)),
  // One store addresses one family of artifacts.
  magic: Uint8Array.of(0x4b, 0x4b, 0x48, 0x50),
})

const artifact = {
  payloadVersion: 1,
  packageHeader: Uint8Array.of(1, 0, 0, 0),
  sections: [{ tag: 1, bytes: new Uint8Array([1, 2, 3]) }],
}

const address = await store.add(artifact)

address // a 16-character hex address for these exact bytes

await store.add(artifact) // one stored copy: the address is already present
const envelope = await store.get(address) // re-hashed, then decoded
```

`add` frames the artifact with its integrity section, hashes the whole envelope, and writes only when the address is
new. `get` reads, re-hashes, and refuses to decode bytes that do not hash to the address they were read from.

### Demo

Compare add requests with the number of stored artifacts as duplicates arrive.

Run from a repository checkout.

```sh
bun run demo:cas
```

![Twelve add requests for three distinct artifacts leave three blobs in the backend, four times fewer than one blob per request.](./figures/duplicate-writes.png)

This fixed sequence adds repeated artifacts to an in-memory backend. Equal bytes share an address, so storage increases
only on the first occurrence of each artifact.

## API

| Export                                                                      | Purpose                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------ |
| `contentAddressedStore({ backend, hash, magic })`                           | Build a store for one artifact family                  |
| `ContentAddressedStore`                                                     | `addressOf`, `add`, `has`, `get`                       |
| `ArtifactBackend`                                                           | `has`, `write`, `read`; the storage the caller injects |
| `Artifact`                                                                  | `magic`, `payloadVersion`, `packageHeader`, `sections` |
| `CAS_ERROR_CODES`, `CAS_INVALID_INPUT_ERROR_CODES`, `CAS_PARSE_ERROR_CODES` | The closed code lists                                  |
| `CasInvalidInputError`, `CasParseError`                                     | The throwing classes                                   |

### Members

Members exist on the store, where `n` is the artifact's byte length.

| Member                | Description                                                           | Cost            |
| --------------------- | --------------------------------------------------------------------- | --------------- |
| `addressOf(artifact)` | The address `add` would use, without writing. Pure.                   | O(n), one hash  |
| `add(artifact)`       | Frame, hash, and write unless the address is present. Resolves to it. | O(n), one write |
| `has(address)`        | Whether the address holds an artifact.                                | O(1) expected   |
| `get(address)`        | Read, re-hash, and decode. Resolves to `undefined` when absent.       | O(n), one hash  |

`get` resolves to `undefined` for an absent address rather than throwing: absence is a normal answer. Every other
failure is a throw with a code from `CAS_ERROR_CODES`.

## Errors

Two classes from [`knotkit/errors`](https://www.npmjs.com/package/knotkit): `CasInvalidInputError` for a caller contract
the store cannot accept and `CasParseError` for stored bytes that are not the artifact their address names. Each carries
`moduleName: 'knotkit/cas'`, a category `_tag`, and a `code`.

| Class                  | Code                 | Thrown when                                                        |
| ---------------------- | -------------------- | ------------------------------------------------------------------ |
| `CasInvalidInputError` | `INVALID_ADDRESS`    | An address is not 1–128 characters of `[A-Za-z0-9_-]`              |
| `CasInvalidInputError` | `INVALID_HASH`       | The injected hash returns something that is not a usable key       |
| `CasInvalidInputError` | `INVALID_ARTIFACT`   | Wire cannot frame the artifact, or the family magic is not 4 bytes |
| `CasParseError`        | `ADDRESS_MISMATCH`   | The stored bytes do not hash to their address                      |
| `CasParseError`        | the wire parse codes | The envelope is malformed, truncated, or fails its CRC             |

The wire codes are the ones a `knotkit/wire` decoder can report: `INVALID_MAGIC`, `UNSUPPORTED_ENVELOPE_VERSION`,
`UNSUPPORTED_PAYLOAD_VERSION`, `INVALID_SECTION_GEOMETRY`, `NONZERO_PADDING`, `MISALIGNED_SECTION`, `TRUNCATED_PAYLOAD`,
`INVALID_CODEC_RESULT`, `DECODE_BUDGET_EXCEEDED`, `UNSTABLE_BUFFER`, `WRONG_FORMAT`, `INTEGRITY_MISMATCH`, and
`UNKNOWN_KIND`. They are `knotkit/wire`'s failure codes, mapped exhaustively at this package's boundary; adding a reason
to `WIRE_FAILURE_CODES` fails to compile here until this package says what it means.

`ADDRESS_MISMATCH` is the code no other package can report, and it is the reason to use a content-addressed store: it
fires when the bytes a backend returned are not the bytes the address names, whether because the backend served the
wrong key, the storage was corrupted, or the injected hash stopped being deterministic.

## Performance

Content addressing costs one extra hash on write and one on read, on top of the framing the owning package would have
done anyway. These timings measure that overhead against the framing alone.

Measured on an Apple M1 Pro, macOS 14.4.1, arm64, Node.js 26.13.1. Each value is the median of the final-repeat p50
latencies from three repeats in one process, running `__tests__/bench/cas.bench.ts`, with a 4 KiB payload and XXH64 as
the injected hash. Times are milliseconds per workload invocation; the operation count is in the workload name, so
divide for a per-artifact figure.

| Workload           | Task                                  | Operations | p50 ms |
| ------------------ | ------------------------------------- | ---------: | -----: |
| Address derivation | `addressOf` (frame + hash)            |        100 |  2.461 |
| Address derivation | `serializeEnvelope` alone (frame)     |        100 |  1.153 |
| Write              | `add`, address already present        |          1 |  0.025 |
| Write              | `add`, first write to a fresh backend |          1 |  0.025 |
| Verified read      | `get` (read, re-hash, decode)         |        100 |  2.373 |
| Verified read      | `backend.read` alone, unverified      |        100 |  0.007 |

Two readings follow. Address derivation costs about 25 µs per 4 KiB artifact, of which roughly 12 µs is framing and 13
µs is the XXH64 pass; a hash is cheap next to the envelope copy, so choosing a cryptographic hash would cost roughly an
order of magnitude more per artifact and buy collision resistance a non-adversarial store does not need. A verified read
costs about 24 µs, dominated by the re-hash and the envelope validation rather than by the backend, so verification is
free next to the work it protects. An idempotent re-add is indistinguishable from a first write in memory, because the
in-memory backend's `has` and `write` are both constant time; a remote backend should expect a round trip for `has`.

Run it from `packages/cas`:

```bash
node ../../node_modules/vitest/vitest.mjs bench --run __tests__/bench/cas.bench.ts \
  --repeats 3 --no-file-parallelism --reporter=json --outputFile=cas-bench.json
```

Invoke Node directly for V8 measurements; wrapping the command in `bun --bun run` can launch Bun benchmark workers.
Re-measure on your deployment hardware and keep generated reports local.

## How it works

An artifact is four inputs to `knotkit/wire`: a four-byte family magic, the owning package's payload version, its opaque
header, and its sections. The store always adds wire's CRC-32 integrity section itself, so a caller cannot choose a
framing that would address the same content differently.

`addressOf` serializes that envelope and passes the bytes to the injected hash. Because the envelope is canonical — the
same artifact always produces the same bytes, in the same order, with the same padding — the address is a function of
content alone. That is what makes deduplication free: two callers that agree on the hash and the framing agree on the
address without coordinating.

`add` frames once, hashes the framed bytes it will actually write, and asks whether the address is present. When it is,
it reads the stored bytes and compares them with the ones it was about to write: equal bytes mean the artifact is
already there, and different bytes mean the hash mapped two artifacts to one address, which is reported as
`ADDRESS_COLLISION`. That comparison is what lets the store depend on a fast non-cryptographic hash without inheriting
its collision behaviour.

`get` validates the address as a storage key, reads, re-hashes, and only then decodes. The re-hash is what distinguishes
this package from a plain blob store: content addressing is a claim about bytes, and a claim nobody checks is a comment.
Decoding runs wire's full envelope validation under this store's magic, so an artifact of another family fails as
`INVALID_MAGIC` rather than decoding under the wrong package's rules.

The store holds no state and starts no timers: the backend owns durability and concurrency, and the hash owns identity.
That is what lets the same code address blobs in a browser cache, an object store, and a test's `Map`.

## References

- [`knotkit/wire`](../wire) owns the envelope, the CRC-32 integrity section, and the failure vocabulary this package
  maps to its own codes.
- [`knotkit/hash`](../hash) supplies the non-cryptographic XXH64 used in the examples and benchmarks; any deterministic
  hash returning a key-shaped string works.
- [Content-addressed storage](https://en.wikipedia.org/wiki/Content-addressable_storage) covers the deduplication and
  verification properties the store relies on.

## License

`knotkit/cas` is available under the [MIT License](../LICENSE).
