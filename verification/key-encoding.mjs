import assert from 'node:assert/strict'
import {
  KEY_TUPLE_PART_KINDS,
  bytesPrefixEnd,
  compareBytes,
  decodeBytesKey,
  decodeDescendingBytesKey,
  decodeFloat64Key,
  decodeInt32Key,
  decodeInt64Key,
  decodeKeyTuple,
  decodeStringKey,
  decodeUint32Key,
  decodeUint64Key,
  encodeBytesKey,
  encodeDescendingBytesKey,
  encodeFloat64Key,
  encodeInt32Key,
  encodeInt64Key,
  encodeKeyTuple,
  encodeStringKey,
  encodeUint32Key,
  encodeUint64Key,
  invertKeyBytes,
} from 'knotkit/key-encoding'

// Each vocabulary mirrors the order of KeyEncoding.tla's tables. Byte strings and strings reach the model as bytes
// and code points, which it orders itself. Numbers reach it as dense ranks in native `<` order, so a rank written in
// the model that disagrees with JavaScript's order fails the check.
const numbers = {
  uint32: [0, 1, 255, 256, 2 ** 31, 2 ** 32 - 1],
  int32: [-(2 ** 31), -256, -1, 0, 1, 2 ** 31 - 1],
  uint64: [0n, 1n, 2n ** 32n, 2n ** 63n, 2n ** 64n - 1n],
  int64: [-(2n ** 63n), -1n, 0n, 1n, 2n ** 63n - 1n],
  float64: [
    -Infinity,
    -Number.MAX_VALUE,
    -1,
    -Number.MIN_VALUE,
    -0,
    0,
    Number.MIN_VALUE,
    1,
    Number.MAX_VALUE,
    Infinity,
  ],
}
const vocabularies = {
  ...numbers,
  bytes: [[], [0], [0, 0], [0, 1], [0, 255], [1], [1, 0], [255], [255, 0], [255, 255]].map((b) => Uint8Array.from(b)),
  // U+FEFF must survive decoding, and U+10000 sorts after U+E000 by code point though `<` puts it first.
  string: ['', '\0', 'a', 'a\0', 'ab', 'é', '\uE000', '\uFEFF', '\uFEFFa', '\u{10000}'],
}

// -0 is an input, never a decoded value: it encodes as 0, and decoding to -0 reports the impossible rank -1.
const canonical = Object.fromEntries(
  Object.entries(numbers).map(([kind, values]) => [kind, [...new Set(values)].filter((v) => !Object.is(v, -0))]),
)

function abstract(kind, value) {
  if (kind === 'bytes') {
    return [...value]
  }

  if (kind === 'string') {
    return [...value].map((character) => character.codePointAt(0))
  }

  if (!canonical[kind].some((known) => Object.is(known, value))) {
    return -1
  }

  return 1 + canonical[kind].filter((known) => known < value).length
}

function observePart({ kind, value, direction }) {
  const index = KEY_TUPLE_PART_KINDS.indexOf(kind)

  assert.ok(index !== -1, `Decoded unknown kind ${kind}`)
  return [index + 1, direction === 'descending' ? 1 : 0, abstract(kind, value)]
}

const signs = (keys, comparable = () => true) =>
  keys.map((left, i) => keys.map((right, j) => (comparable(i, j) ? compareBytes(left, right) : 2)))

// Untagged codecs per kind. A fixed-width or self-delimiting key reverses under invertKeyBytes.
const fixed = (encode, decode) => ({
  ascending: [encode, (key) => decode(key)],
  descending: [(value) => invertKeyBytes(encode(value)), (key) => decode(invertKeyBytes(key))],
})
const scalarCodecs = {
  bytes: {
    ascending: [encodeBytesKey, (key) => decodeBytesKey(key)[0]],
    descending: [encodeDescendingBytesKey, (key) => decodeDescendingBytesKey(key)[0]],
  },
  string: fixed(encodeStringKey, (key) => decodeStringKey(key)[0]),
  uint32: fixed(encodeUint32Key, decodeUint32Key),
  int32: fixed(encodeInt32Key, decodeInt32Key),
  uint64: fixed(encodeUint64Key, decodeUint64Key),
  int64: fixed(encodeInt64Key, decodeInt64Key),
  float64: fixed(encodeFloat64Key, decodeFloat64Key),
}

const describe = (value) =>
  value instanceof Uint8Array
    ? `[${value}]`
    : typeof value === 'bigint'
      ? `${value}n`
      : Object.is(value, -0)
        ? '-0'
        : JSON.stringify(value)

function tupleObservation(tuples) {
  const keys = tuples.map((parts) => encodeKeyTuple(parts))

  return [keys.map((key) => decodeKeyTuple(key).map(observePart)), signs(keys)]
}

export const keyEncoding = []

for (const kind of KEY_TUPLE_PART_KINDS) {
  const values = vocabularies[kind]
  const inputs = ['ascending', 'descending'].flatMap((direction) => values.map((value) => ({ value, direction })))

  if (kind in numbers) {
    const ordered = values.every((value, i) => i === 0 || values[i - 1] <= value)

    assert.ok(ordered, `${kind} vocabulary must ascend so its ranks match KeyEncoding.tla`)
  }

  keyEncoding.push({
    pkg: 'key-encoding',
    kinds: [kind],
    factory: 'encodeKeyTuple',
    model: 'KeyEncoding',
    constants: `Family = "${kind}"`,
    actions: inputs.map(({ value, direction }) => `${kind} ${describe(value)} ${direction}`),
    depth: 2,
    replay(history) {
      const chosen = history.map((op) => inputs[op - 1])
      const [decoded, tupleSigns] = tupleObservation(chosen.map((part) => [{ kind, ...part }]))
      const scalarKeys = chosen.map(({ value, direction }) => scalarCodecs[kind][direction][0](value))
      const scalarDecoded = scalarKeys.map((key, i) => {
        const { direction } = chosen[i]

        return [observePart({ kind, direction, value: scalarCodecs[kind][direction][1](key) })]
      })
      const sameDirection = (i, j) => chosen[i].direction === chosen[j].direction

      return [decoded, tupleSigns, scalarDecoded, signs(scalarKeys, sameDirection)]
    },
  })
}

const descending = 'descending'
const composite = [
  [],
  [{ kind: 'string', value: 'a' }],
  [
    { kind: 'string', value: 'a' },
    { kind: 'uint64', value: 2n ** 32n, direction: descending },
  ],
  [
    { kind: 'string', value: 'a' },
    { kind: 'uint64', value: 1n, direction: descending },
  ],
  [
    { kind: 'string', value: 'a' },
    { kind: 'uint64', value: 2n ** 64n - 1n, direction: descending },
  ],
  [
    { kind: 'string', value: 'a\0' },
    { kind: 'uint64', value: 0n, direction: descending },
  ],
  [
    { kind: 'string', value: 'b' },
    { kind: 'uint64', value: 0n, direction: descending },
  ],
  [
    { kind: 'bytes', value: Uint8Array.of(), direction: descending },
    { kind: 'int32', value: 1 },
  ],
  [
    { kind: 'bytes', value: Uint8Array.of(0), direction: descending },
    { kind: 'int32', value: -1 },
  ],
  [
    { kind: 'bytes', value: Uint8Array.of(0), direction: descending },
    { kind: 'int32', value: 0 },
  ],
  [{ kind: 'bytes', value: Uint8Array.of(0, 255), direction: descending }],
  [
    { kind: 'float64', value: -0, direction: descending },
    { kind: 'int64', value: -1n },
  ],
  [
    { kind: 'float64', value: 0, direction: descending },
    { kind: 'int64', value: -(2n ** 63n) },
  ],
  [
    { kind: 'uint32', value: 255 },
    { kind: 'string', value: '\uFEFF' },
  ],
]

keyEncoding.push({
  pkg: 'key-encoding',
  kinds: [],
  scenario: 'composite',
  factory: 'encodeKeyTuple',
  model: 'KeyEncoding',
  constants: 'Family = "composite"',
  actions: composite.map(
    (parts) =>
      `(${parts.map(({ kind, value, direction = 'ascending' }) => `${kind} ${describe(value)} ${direction}`).join(', ')})`,
  ),
  depth: 3,
  replay(history) {
    return tupleObservation(history.map((op) => composite[op - 1]))
  },
})

// Every key of up to four bytes over {0, 1, 2, 254, 255}, matching PrefixEnd.tla's Universe.
const alphabet = [0, 1, 2, 254, 255]
const universe = [[]]

for (let length = 1, layer = [[]]; length <= 4; length += 1) {
  layer = layer.flatMap((key) => alphabet.map((byte) => [...key, byte]))
  universe.push(...layer)
}

const appended = [0x00, 0x01, 0xfe, 0xff]

keyEncoding.push({
  pkg: 'key-encoding',
  kinds: [],
  scenario: 'prefix-end',
  factory: 'bytesPrefixEnd',
  model: 'PrefixEnd',
  actions: appended.map((byte) => `append 0x${byte.toString(16).padStart(2, '0')}`),
  depth: 3,
  replay(history) {
    const prefix = Uint8Array.from(history.map((op) => appended[op - 1]))
    const end = bytesPrefixEnd(prefix)
    const inRange = universe.filter((key) => {
      const bytes = Uint8Array.from(key)

      return compareBytes(prefix, bytes) <= 0 && (end === undefined || compareBytes(bytes, end) < 0)
    })

    return [end === undefined ? [] : [...end], inRange]
  },
})
