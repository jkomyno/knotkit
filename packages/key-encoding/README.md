# `knotkit/key-encoding`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/key-encoding/)

Encode integers, doubles, byte strings, strings, and tuples of them as byte keys whose unsigned byte order matches the
order of the values. A key-value store, an LSM tree, a sorted file, or IndexedDB that only compares bytes then sorts
composite keys correctly, including signed numbers, a descending field, and a string that is a prefix of another.

## Install

```bash
npm install knotkit
```

`knotkit/key-encoding` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { bytesPrefixEnd, compareBytes, decodeKeyTuple, encodeKeyTuple } from 'knotkit/key-encoding'

// (user key ascending, sequence number descending): the newest version of each key sorts first.
const rows: [userKey: string, sequence: bigint][] = [
  ['b', 1n],
  ['a', 2n],
  ['a', 7n],
]
const keys = rows.map(([userKey, sequence]) =>
  encodeKeyTuple([
    { kind: 'string', value: userKey },
    { kind: 'uint64', value: sequence, direction: 'descending' },
  ]),
)

const order = keys.toSorted(compareBytes).map((key) => decodeKeyTuple(key).map((part) => part.value))
// [['a', 7n], ['a', 2n], ['b', 1n]]

// Every key under user 'a' lies in [prefix, end).
const prefix = encodeKeyTuple([{ kind: 'string', value: 'a' }])
const end = bytesPrefixEnd(prefix)
```

## Terms

- A **key** is a `Uint8Array` compared by `compareBytes`: unsigned bytes, left to right, a proper prefix first. This is
  the order of `memcmp`, LevelDB's default comparator, and IndexedDB's binary keys.
- A codec is **order-preserving** when `a < b` exactly when `compareBytes(encode(a), encode(b)) < 0`.
- A key is **self-delimiting** when a decoder finds its end without being told its length, so another key can follow it.
  Fixed-width integers and doubles are self-delimiting by width; byte strings and strings by a terminator.
- A **tuple** is a composite key of **parts**, each with a `kind` from `KEY_TUPLE_PART_KINDS` and a `direction`.

## API

| Export                                                 | Value                                           | Width              |
| ------------------------------------------------------ | ----------------------------------------------- | ------------------ |
| `encodeUint32Key`, `decodeUint32Key`                   | integer in `0 .. 2^32 - 1`                      | 4 bytes            |
| `encodeInt32Key`, `decodeInt32Key`                     | integer in `-2^31 .. 2^31 - 1`                  | 4 bytes            |
| `encodeUint64Key`, `decodeUint64Key`                   | `bigint` in `0n .. 2n ** 64n - 1n`              | 8 bytes            |
| `encodeInt64Key`, `decodeInt64Key`                     | `bigint` in `-(2n ** 63n) .. 2n ** 63n - 1n`    | 8 bytes            |
| `encodeFloat64Key`, `decodeFloat64Key`                 | any number except `NaN`; `-0` is written as `0` | 8 bytes            |
| `encodeBytesKey`, `decodeBytesKey`                     | `Uint8Array`, ascending                         | length + 2 + zeros |
| `encodeDescendingBytesKey`, `decodeDescendingBytesKey` | `Uint8Array`, descending                        | length + 2 + zeros |
| `encodeStringKey`, `decodeStringKey`                   | well-formed string, by Unicode code point       | UTF-8 + 2 + zeros  |
| `encodeKeyTuple`, `decodeKeyTuple`                     | `readonly KeyTuplePart[]`                       | 1 tag + payload    |
| `compareBytes(left, right)`                            | `-1`, `0`, or `1`; an `Order<Uint8Array>`       |                    |
| `commonPrefixLength(left, right)`                      | leading bytes the two keys share                |                    |
| `bytesPrefixEnd(prefix)`                               | exclusive upper bound of a prefix scan          |                    |
| `invertKeyBytes(bytes)`                                | bitwise complement, reversing equal-length keys |                    |

"Zeros" counts the `0x00` bytes of the value, each of which takes two bytes in the key.

Every `decode*Key` takes an optional `offset`. Without it, the whole array must be exactly one key, and bytes after the
key fail with `TRAILING_BYTES`. With it, the key is read in place and the rest of the array is left to the caller.
`decodeBytesKey`, `decodeDescendingBytesKey`, and `decodeStringKey` return `[value, nextOffset]`, the offset after the
key's terminator, so a hand-built composite key can be read one field at a time.

`KeyTuplePart` is a union over `kind`: `bytes` holds a `Uint8Array`, `string` a string, `uint32` and `int32` and
`float64` a number, `uint64` and `int64` a `bigint`. `direction` is `'ascending'` when omitted. `decodeKeyTuple` returns
every part with an explicit direction. Tuples compare part by part, each in its own direction, and a tuple sorts before
every longer tuple it prefixes. Encode the parts of one index in one schema: the order between two different kinds at
the same position is defined by their tags and carries no meaning.

String keys sort by Unicode code point, which matches JavaScript's `<` except where a supplementary character (above
U+FFFF) meets one in U+E000 .. U+FFFF: `<` compares UTF-16 code units and puts the supplementary character first.

`invertKeyBytes` reverses the order only of keys of one length. A variable-length descending field needs
`encodeDescendingBytesKey`, or a `'descending'` tuple part, which reverse prefixes too.

`compareBytes` and `commonPrefixLength` do not validate their arguments, because they run on every comparison of a sort
or a tree; every other export does.

## Format

| Kind      | Tag (ascending, descending) | Ascending payload                                                       |
| --------- | --------------------------- | ----------------------------------------------------------------------- |
| `bytes`   | `0x01`, `0x81`              | each `0x00` as `0x00 0xff`, then `0x00 0x00`                            |
| `string`  | `0x02`, `0x82`              | UTF-8 bytes under the `bytes` escape                                    |
| `uint32`  | `0x03`, `0x83`              | big-endian                                                              |
| `int32`   | `0x04`, `0x84`              | big-endian with the sign bit flipped                                    |
| `uint64`  | `0x05`, `0x85`              | big-endian                                                              |
| `int64`   | `0x06`, `0x86`              | big-endian with the sign bit flipped                                    |
| `float64` | `0x07`, `0x87`              | IEEE-754 big-endian; sign bit flipped when `>= 0`, every bit when `< 0` |

A descending part writes the bitwise complement of its ascending payload. The scalar codecs write the ascending payload
without a tag, and `encodeDescendingBytesKey` writes the complemented `bytes` payload. The tag numbers are part of the
format: a new kind is appended, never inserted.

## Errors

`KeyEncodingInvalidInputError` extends `InvalidInputError` and `KeyEncodingParseError` extends `ParseError`, both from
[`knotkit/errors`](../errors/README.md). Their `moduleName` is `'knotkit/key-encoding'`; the codes appear in
`KEY_ENCODING_INVALID_INPUT_ERROR_CODES`, `KEY_ENCODING_PARSE_ERROR_CODES`, and `KEY_ENCODING_ERROR_CODES`.

| Code                      | Class                          | When it is thrown                                                                                                                                                           |
| ------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVALID_KEY_VALUE`       | `KeyEncodingInvalidInputError` | A value is outside its codec's domain, `NaN`, a string with an unpaired surrogate, a part with an unknown kind or direction, or not a `Uint8Array` where bytes are expected |
| `INVALID_OFFSET`          | `KeyEncodingInvalidInputError` | `offset` is not an integer in `0 .. bytes.byteLength`                                                                                                                       |
| `TRUNCATED_KEY`           | `KeyEncodingParseError`        | The bytes end inside a fixed-width payload, an escape, or before a terminator                                                                                               |
| `INVALID_ESCAPE_SEQUENCE` | `KeyEncodingParseError`        | A `0x00` in a byte string is followed by a byte other than `0xff` or `0x00`                                                                                                 |
| `UNKNOWN_PART_TAG`        | `KeyEncodingParseError`        | A tuple tag names no part kind                                                                                                                                              |
| `INVALID_UTF8`            | `KeyEncodingParseError`        | A string payload is not well-formed UTF-8                                                                                                                                   |
| `NON_CANONICAL_FLOAT64`   | `KeyEncodingParseError`        | A `float64` payload holds a `NaN` or `-0` bit pattern, which no encoder writes                                                                                              |
| `TRAILING_BYTES`          | `KeyEncodingParseError`        | A `decode*Key` call without an offset finds bytes after the key                                                                                                             |

Every decoder accepts exactly the bytes an encoder writes, so a decoded value re-encodes to the bytes it was read from.

## Performance

Fixed-width codecs run in O(1); byte and string codecs in O(length); `encodeKeyTuple` and `decodeKeyTuple` in O(total
key bytes), allocating the result once. `compareBytes` runs in O(length of the shared prefix + 1).

On an Apple M1 Pro with Bun 1.4.4, over 10,000 `(string, uint64 descending)` rows, `encodeKeyTuple` took a mean 4.6 ms
against 3.6 ms for encoding the two fields with the scalar codecs and concatenating them by hand, and `decodeKeyTuple`
took 3.7 ms. Sorting the encoded keys with `compareBytes` took 1.7 ms against 2.4 ms for sorting the unencoded rows with
a structural comparator. The relative margins were 1 to 7 percent over 50 samples.

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/key-encoding` to
reproduce them. [Benchmark suite](./__tests__/bench/key-encoding.bench.ts)

## How it works

Big-endian bytes compare in the order of the unsigned integers they spell. Flipping the sign bit of a two's-complement
integer moves negative values below positive ones while keeping each half in order. An IEEE-754 double with its sign bit
clear already sorts like an unsigned integer, so flipping that bit places it above every negative double; a negative
double sorts backwards, so complementing all its bits reverses it into place below them.

A byte string is variable-length, so it needs an end marker that sorts below every content byte. The escape writes each
content `0x00` as `0x00 0xff` and ends with `0x00 0x00`. Where one string is a prefix of another, the shorter ends with
`0x00 0x00` where the longer continues with either a content byte above `0x00` or `0x00 0xff`, so the shorter sorts
first, as `compareBytes` orders the raw strings. Because the terminator cannot occur inside an encoded string, no
encoding is a prefix of another, and complementing every byte then reverses the order exactly; that is the descending
encoding.

A tuple is the concatenation of its parts. Each part is self-delimiting, so the first differing part decides the
comparison, and a tuple that runs out first sorts first.

### Formal verification

Run `bun run check:structures key-encoding`. The [TLA+ model](../../verification/models/KeyEncoding.tla) holds each key
as a tuple of parts and orders it independently: byte strings by their bytes, strings by code point, numbers by their
rank under JavaScript's `<`, tuples part by part with each tag first and a proper prefix first. For every pair of keys,
the [replay](../../verification/key-encoding.mjs) checks that `compareBytes` gives the model's sign and that each key
decodes to the value encoded. It does so through `encodeKeyTuple` and through the matching scalar codec, both ascending
and descending, so equal values share one key and distinct values never do.

Each kind runs ten byte strings or strings, or five to ten numbers, in both directions, through depth two: 1,799
histories. The byte strings mix `0x00` and `0xff` with prefixes. The strings include U+0000, a leading U+FEFF, and
U+10000 against U+E000. The numbers include each kind's bounds, `±Infinity`, the smallest subnormals, and `-0`. Fourteen
composite keys of zero to two parts run through depth three: 2,955 histories. A
[second model](../../verification/models/PrefixEnd.tla) checks `bytesPrefixEnd` on every prefix of up to three bytes
from `0x00`, `0x01`, `0xfe`, and `0xff`. The bound must match drop-trailing-`0xff`-then-increment, and the keys in
`[prefix, end)` must be exactly the keys of up to four bytes that start with the prefix.

In a scratch change, each of these failed: writing `-0`'s own bit pattern after `float64 -0`, a decoder that strips
U+FEFF after `string "\uFEFF"`, a terminator above the escaped zero after `bytes []` then `bytes [0]`, an uncomplemented
descending terminator after descending `bytes []`, `int32` without the sign flip after `-2^31` then `0`, keeping a
trailing `0xff` in `bytesPrefixEnd` after appending `0xff`, and a `compareBytes` that puts a prefix last after the empty
tuple then `("a")`.

## References

- [FoundationDB tuple layer](https://github.com/apple/foundationdb/blob/main/design/tuple.md), the source of the
  `0x00 0xff` escape and the sign-flip and complement encodings of integers and doubles.
- [IEEE 754-2019](https://standards.ieee.org/ieee/754/6210/), the binary64 layout.

## License

`knotkit/key-encoding` is available under the [MIT License](../LICENSE).
