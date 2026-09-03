# `@knotkit/wire`

`@knotkit/wire` encodes bounded binary envelopes and element codecs for Knotkit structures. Structure packages use it to
validate hostile bytes before materializing state; applications normally use those structure packages directly.

## Install

```bash
bun add @knotkit/wire
```

## Use

Package authors provide four package-specific magic bytes, a payload version, a package header, and tagged payload
sections. Applications call the owning structure package's `serialize*` and `deserialize*` functions instead.

```ts
import { deserializeEnvelope, serializeEnvelope } from '@knotkit/wire'

const magic = Uint8Array.of(0x4b, 0x4b, 0x45, 0x58)
const bytes = serializeEnvelope({
  magic,
  payloadVersion: 1,
  packageHeader: Uint8Array.of(1),
  sections: [{ tag: 1, bytes: Uint8Array.of(2, 3) }],
})

const decoded = deserializeEnvelope(bytes, magic, failureFactories)
```

`failureFactories` is an exhaustive `WireFailureFactories<PackageParseError>` record. It maps every
`WIRE_FAILURE_REASONS` member to the owning package's `ParseError`, so malformed bytes never escape as a wire-package
error. Build it with `wireFailureFactories`, which hands each factory the `WIRE_FAILURE_CODES` spelling of its reason:

```ts
import { wireFailureFactories } from '@knotkit/wire'

const failureFactories = wireFailureFactories((code, detail) => new TrieParseError(code, detail))
```

`WIRE_FAILURE_CODES` maps every kebab-case reason to its `SCREAMING_SNAKE_CASE` code, so the package `ParseError`
constructor type-checks that the package's closed code list covers all twelve reasons.

## API

| Export                                                    | Purpose                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `serializeEnvelope`, `deserializeEnvelope`                | Write and validate the common envelope                                   |
| `ElementCodec<T>`, `isElementCodec`                       | Describe and recognize a generic element codec                           |
| `encodeElements`, `decodeElements`                        | Encode and stage generic element runs                                    |
| `encodeInjectiveElements`                                 | Encode a run, proving the codec injective over its values                |
| `stringCodec`, `uint32Codec`, `uint64Codec`               | Injective codecs for common exact domains                                |
| `float64Codec`                                            | Canonical IEEE-754 codec (`-0` canonicalizes to `0`; NaNs may normalize) |
| `chooseIntegerWidth`, `writeIntegerRun`, `readIntegerRun` | Right-size unsigned fixed-width runs                                     |
| `writeUnsigned`, `readUnsigned`, `integerWidthMaximum`    | Move one unsigned field of a declared width inside a bounded view        |
| `encodeDeltas`, `decodeDeltas`                            | Transform sorted unsigned runs to and from deltas                        |
| `encodeStringTable`, `decodeStringTable`                  | Encode strict UTF-8 strings once per artifact                            |
| `assertStableBuffer`, `assertDecodeBudget`                | Reject mutable-length buffers and counts above a package budget          |
| `requireSection`                                          | Return one required tag or map missing/duplicate tags to package failure |
| `rejectSection`                                           | Fail when an artifact carries a tag its layout forbids                   |
| `wireFailureFactories`, `WIRE_FAILURE_CODES`              | Build one package parse-error factory per failure reason                 |
| `writeSemver`, `readSemver`                               | Write and read a producer version as three unsigned 16-bit fields        |
| `readUint32ViewOrCopy`                                    | View aligned unsigned state, or copy it when compatibility requires      |
| `crc32`                                                   | Compute the checksum used by the optional integrity section              |

The shipped codecs are injective under their stated equality domains. A caller-supplied codec must also be injective
under the structure's equality relation: distinct stored values must not encode to the same bytes. If that condition
does not hold, the structure's round-trip contract does not hold. `encodeInjectiveElements` checks it while encoding:
two positions may share an encoding only when the caller's `equals` reports them equal, and without `equals` every
position must encode to distinct bytes.

### Integer runs

`writeIntegerRun` and `readIntegerRun` store unsigned values at one declared little-endian width, and
`chooseIntegerWidth` picks the smallest width that fits a declared maximum:

| Width | Field  | Maximum               |
| ----- | ------ | --------------------- |
| 1     | uint8  | 255                   |
| 2     | uint16 | 65,535                |
| 4     | uint32 | 4,294,967,295         |
| 8     | uint64 | 9,007,199,254,740,991 |

A width-8 field is a true unsigned 64-bit integer, but a run decodes into JavaScript numbers, so `readIntegerRun` maps
any field above `Number.MAX_SAFE_INTEGER` to the package's `invalid-section-geometry` failure rather than returning a
lossy value.

### Binary envelope

All integers are little-endian. The fixed prefix is followed by the owning package's opaque header, a directory, zero
padding to an eight-byte boundary, and the tagged sections:

```text
  0               4 5 6       8      10      12              16
+-----------------+-+-+-------+-------+-------+----------------+
| package magic   |e|p| count | hlen  | zero  | body length    |
+-----------------+-+-+-------+-------+-------+----------------+

e=envelope version (u8), p=package payload version (u8),
count=section count (u16), hlen=package-header bytes (u16),
zero=reserved (u16), body length=u32
```

Each 12-byte directory entry is `{ tag: u8, reserved: 3 zero bytes, offset: u32, length: u32 }`. Offsets are absolute
from the start of the artifact, are eight-byte aligned, and partition the remaining bytes in directory order. Padding
between the directory or sections and the next alignment boundary must be zero. The decoder reconciles the declared body
length, header length, directory, offsets, lengths, alignment, padding, and final byte before returning any package
bytes.

The four magic bytes identify the producing package without an external schema. Envelope version 1 describes this shared
framing; the payload version belongs to the structure package and changes independently. Unknown section tags are
validated and may be skipped without copying when the package supplies `retainSection`, which permits additive payload
data without changing the envelope.

Passing `{ integrity: true }` to `serializeEnvelope`, or to a structure serializer that exposes the option, appends the
reserved `0xff` section containing CRC-32 over the complete artifact with the checksum field zeroed.
`deserializeEnvelope` verifies the section whenever present. It detects accidental corruption at rest; it is not
authentication and does not defend against a crafted artifact.

## Errors

Invalid API arguments throw `WireInvalidInputError`, whose closed `WIRE_INVALID_INPUT_ERROR_CODES` list holds four
codes:

| Code                   | Raised when                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `INVALID_ARGUMENT`     | An argument violates a documented bound, shape, or limit                                            |
| `INVALID_STRING`       | A string carries an unpaired surrogate, so it has no strict UTF-8 encoding                          |
| `INVALID_CODEC_RESULT` | A caller-supplied codec throws a foreign error or returns something other than bytes                |
| `NON_INJECTIVE_CODEC`  | A codec emits no bytes for a value, or identical bytes for two values the caller treats as distinct |

Decode failures use the caller's exhaustive factory record and therefore throw the structure package's own `ParseError`
and code. The closed `WIRE_FAILURE_REASONS` list includes invalid magic or versions, malformed geometry, padding or
alignment, truncation, bad codec results, exceeded budgets, unstable buffers, wrong-format input, and integrity
mismatch.

## Performance

`bun --bun run --filter @knotkit/wire bench` measures envelope encode and decode with 32 sections and 32,768 payload
bytes, compares `encodeElements` with `encodeInjectiveElements` over 100,000 uint32 values, where the injectivity proof
costs roughly 1.5x the plain run, and times `writeIntegerRun` and `readIntegerRun` at every width over 100,000 values.
Widths 1, 2, and 4 write through a typed-array bulk copy on little-endian hosts and read through a typed-array view when
the section is aligned; width 8 and unaligned or big-endian inputs fall back to `DataView`. Structure-package
serialization benchmarks measure complete public workloads and compare binary bytes with the UTF-8 size of their JSON
projections.

## How it works

Envelope validation closes the complete byte range before a structure reads counts or allocates mutable state. Package
decoders then reconcile their declared counts with section lengths, apply explicit decode budgets, decode generic values
into staging arrays, validate structure invariants, and only then construct live state.

`deserializeEnvelope` copies the package header and every retained section. A structure filters to its known tags, may
use compatible typed-array views during validation, and copies accepted state before returning, so later mutation of the
caller's buffer cannot alter the restored structure.

## License

[MIT](./LICENSE)
