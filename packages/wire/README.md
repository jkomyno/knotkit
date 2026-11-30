# `knotkit/wire`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/wire&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fwire)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/wire/)

`knotkit/wire` encodes bounded binary envelopes and element codecs for Knotkit structures. Structure packages use it to
validate hostile bytes before materializing state; applications normally use those structure packages directly, and only
package authors import `knotkit/wire` itself.

## Install

```bash
npm install knotkit
```

`knotkit/wire` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

A module declares its binary artifact once: four magic bytes, the payload version it reads, the byte each kind is
written as, the section tags it reads, and how a wire failure becomes its own error. The format then owns everything a
decoder does before it reads its own header, and everything an encoder does after it has built its own sections:

```ts
import { InvalidInputError, ParseError } from 'knotkit/errors'
import { artifactFormat } from 'knotkit/wire'

class ExampleParseError extends ParseError<string> {
  readonly moduleName = 'knotkit/example'
}

class ExampleInvalidInputError extends InvalidInputError<string> {
  readonly moduleName = 'knotkit/example'
}

const FORMAT = artifactFormat({
  name: 'example',
  magic: Uint8Array.of(0x4b, 0x4b, 0x45, 0x58),
  payloadVersion: 1,
  kindTags: { dense: 1, sparse: 2 },
  sectionTags: [1],
  wrongFormatHint: 'use deserializeExampleJson for object projections',
  parseError: (code, detail) => new ExampleParseError(code, detail),
  serializationCodes: {
    INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
    INVALID_STRING: 'SERIALIZATION_LIMIT_EXCEEDED',
    INVALID_CODEC_RESULT: 'INVALID_CODEC_RESULT',
    NON_INJECTIVE_CODEC: 'NON_INJECTIVE_CODEC',
  },
  invalidInputError: (code, detail) => new ExampleInvalidInputError(code, detail),
})

const bytes = FORMAT.serialize(() => ({
  packageHeader: Uint8Array.of(FORMAT.kindTag('dense')),
  sections: [{ tag: 1, bytes: Uint8Array.of(2, 3) }],
}))

const { packageHeader, sections } = FORMAT.deserialize(bytes)
const kind = FORMAT.kindOf(packageHeader[0])
```

`deserialize` takes `unknown`. It refuses a value that is not a `Uint8Array` as `wrong-format`, validates the envelope,
refuses another payload version as `unsupported-payload-version`, and returns the header and the sections whose tags the
module reads. `kindOf` refuses a tag no kind is written as with `unknown-kind`. `serialize` runs the callback inside the
caller-contract translation, so a codec or string-table failure raised while the sections are built leaves as the
module's own invalid-input error.

`FORMAT.failures` is the module's `WireFailureFactories` record, for the guards and readers below.
`wireFailureFactories` hands each factory the `WIRE_FAILURE_CODES` spelling of its reason, so the package's closed
`ParseError` code list must cover every `WIRE_FAILURE_REASONS` member and malformed bytes never escape as a wire-package
error. `serializeEnvelope` and `deserializeEnvelope` remain the framing underneath, for a caller such as `knotkit/cas`
that stores artifacts it does not own.

### Demo

Use the overhead curve to plan envelope size before adding integrity checks.

Run from a repository checkout.

```sh
bun run demo:wire
```

![A fixed 32 bytes of framing, or 56 with the checksum, is 67% of a 16-byte payload's envelope and 3% of a 1 KiB one.](./figures/envelope-overhead.png)

The demo holds the package header and section count fixed and measures the bytes produced by `serializeEnvelope`. The
optional checksum adds 24 bytes for this envelope shape.

## API

| Export                                                    | Purpose                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `artifactFormat`, `ArtifactFormat<Kind, Failure>`         | Declare a module's artifact once and share the decoder prelude           |
| `serializeEnvelope`, `deserializeEnvelope`                | Write and validate the common envelope                                   |
| `inspectEnvelope`, `WireEnvelopeParts`                    | Take a valid envelope apart into the parts `serializeEnvelope` takes     |
| `tamperEnvelope`, `WIRE_TAMPER_REASONS`                   | Damage a valid artifact so decoding fails for exactly one reason         |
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
| `wireFailureFactories`, `WIRE_FAILURE_CODES`, `failWire`  | Build and invoke one package parse-error factory per failure reason      |
| `stateBridge`, `StateBridge<State>`                       | Hand a factory's closure state to the package's own serializer           |
| `mapWireSerializationError`, `WireSerializationCodeMap`   | Translate wire caller-contract failures into a package's own codes       |
| `writeSemver`, `readSemver`                               | Write and read a producer version as three unsigned 16-bit fields        |
| `readUint32ViewOrCopy`                                    | View aligned unsigned state, or copy it when compatibility requires      |
| `crc32`                                                   | Compute the checksum used by the optional integrity section              |

The shipped codecs are injective under their stated equality domains. A caller-supplied codec must also be injective
under the structure's equality relation: distinct stored values must not encode to the same bytes, or the structure's
round-trip contract does not hold. `encodeInjectiveElements` checks this while encoding: two positions may share an
encoding only when the caller's `equals` reports them equal, and without `equals` every position must encode to distinct
bytes.

### State bridges

A structure package sometimes has to hand private closure state to its own serializer without exposing that state on the
public interface. `stateBridge(key)` returns the package-scoped bridge for that job:

```ts
import { stateBridge } from 'knotkit/wire'

const bridge = stateBridge<{ nodes: readonly number[] }>('knotkit/example/internal-state@1')

const structure: object = {}
bridge.attach(structure, { nodes: [1, 2, 3] })
bridge.stateOf(structure) // { nodes: [1, 2, 3] }
Object.keys(structure) // []
```

The key must read `knotkit/<module>/<name>@<version>`. The global symbol registry, rather than a module-scoped symbol,
is what lets a structure built by one copy of a package be read by another copy in the same realm. `stateOf` reads an
own data property only: an inherited key and an accessor are both reported as absent, and the accessor is never invoked,
so a hostile object cannot run code through the bridge. Nothing about the attached state is part of any wire format.

### Serialization error translation

Wire rejects a caller contract for four reasons — `INVALID_ARGUMENT`, `INVALID_STRING`, `INVALID_CODEC_RESULT`, and
`NON_INJECTIVE_CODEC` — and a structure package must restate each one in its own closed invalid-input list.
`mapWireSerializationError` runs one write and performs that translation, so a caller catching the package's
`InvalidInputError` never sees a bare `WireInvalidInputError` escape:

```ts
import { mapWireSerializationError, type WireSerializationCodeMap } from 'knotkit/wire'

const codes: WireSerializationCodeMap<'SERIALIZATION_LIMIT_EXCEEDED' | 'INVALID_CODEC_RESULT'> = {
  INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_STRING: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_CODEC_RESULT: 'INVALID_CODEC_RESULT',
  NON_INJECTIVE_CODEC: 'SERIALIZATION_LIMIT_EXCEEDED',
}

mapWireSerializationError(
  codes,
  (code, detail) => new ExampleInvalidInputError(code, detail),
  'example artifact',
  () => encodeSomething(),
)
```

The record is required to be total, which is the point: adding a code to `WireInvalidInputErrorCode`, or removing one
from the package's closed list, fails to typecheck at every package that has not said what the failure means.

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
framing; the payload version number belongs to the structure package and changes independently, and `artifactFormat`
makes the comparison, so every module refuses another payload version for the same reason. Unknown section tags are
validated and may be skipped without copying when the package supplies `retainSection`, or lists the tags it reads in
its format, which permits additive payload data without changing the envelope.

Passing `{ integrity: true }` to `serializeEnvelope`, or to a structure serializer that exposes the option, appends the
reserved `0xff` section containing CRC-32 over the complete artifact with the checksum field zeroed.
`deserializeEnvelope` verifies the section whenever present. It detects accidental corruption at rest; it is not
authentication and does not defend against a crafted artifact.

## Errors

Invalid API arguments throw `WireInvalidInputError`, an `InvalidInputError` from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit) carrying a code from the closed
`WIRE_INVALID_INPUT_ERROR_CODES` list:

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { encodeInjectiveElements, type ElementCodec } from 'knotkit/wire'

// Deliberately broken: every value encodes to the same byte.
const codec: ElementCodec<number> = {
  encode: () => new Uint8Array([0]),
  decode: () => 0,
}

try {
  encodeInjectiveElements([1, 2], codec)
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/wire' && error.code === 'NON_INJECTIVE_CODEC') {
    // two distinct values shared an encoding
  }
}
```

| Code                   | Thrown when                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `INVALID_ARGUMENT`     | An argument violates a documented bound, shape, or limit                                            |
| `INVALID_STRING`       | A string carries an unpaired surrogate, so it has no strict UTF-8 encoding                          |
| `INVALID_CODEC_RESULT` | A caller-supplied codec throws a foreign error or returns something other than bytes                |
| `NON_INJECTIVE_CODEC`  | A codec emits no bytes for a value, or identical bytes for two values the caller treats as distinct |

Decode failures use the caller's exhaustive factory record and therefore throw the structure package's own `ParseError`
and code. The closed `WIRE_FAILURE_REASONS` list includes invalid magic or versions, malformed geometry, padding or
alignment, truncation, bad codec results, exceeded budgets, unstable buffers, wrong-format input, integrity mismatch,
and an unknown kind tag.

### Testing a decoder

`inspectEnvelope` takes any valid envelope apart into owned copies of its magic, payload version, header, sections, and
integrity flag, which is the shape `serializeEnvelope` takes back. `tamperEnvelope(bytes, reason)` returns a damaged
copy that fails for exactly one of `WIRE_TAMPER_REASONS`. Both reject bytes that are not a valid envelope with
`INVALID_ARGUMENT`: they are tools for artifacts a test already trusts, not decoders. A suite reaches them through
`editArtifact` and `wireConformanceRows` in [`knotkit/testing`](../testing), so no test computes an offset from the
layout above.

## Performance

Figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from
`packages/wire` on the target hardware. The bench measures envelope encode and decode with 32 sections and 32,768
payload bytes, sets `artifactFormat` beside the bare envelope calls on the same artifact with the same sections
retained, compares `encodeElements` with `encodeInjectiveElements` over 100,000 uint32 values, where the injectivity
proof costs roughly 1.5x the plain run, and times `writeIntegerRun` and `readIntegerRun` at every width over 100,000
values.

## How it works

Envelope validation closes the complete byte range before a structure reads counts or allocates mutable state. Package
decoders then reconcile their declared counts with section lengths, apply explicit decode budgets, decode generic values
into staging arrays, validate structure invariants, and only then construct live state.

`deserializeEnvelope` copies the package header and every retained section. A structure filters to its known tags, may
use compatible typed-array views during validation, and copies accepted state before returning, so later mutation of the
caller's buffer cannot alter the restored structure. Integer runs at widths 1, 2, and 4 write through a typed-array bulk
copy on little-endian hosts and read through a typed-array view when the section is aligned; width 8 and unaligned or
big-endian inputs fall back to `DataView`.

## License

`knotkit/wire` is available under the [MIT License](../LICENSE).
