import { benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'

import {
  artifactFormat,
  deserializeEnvelope,
  encodeElements,
  encodeInjectiveElements,
  serializeEnvelope,
  uint32Codec,
  WireInvalidInputError,
} from '../../src'

import { failureFactories } from '../test-support'

const benchmark = benchmarkTest(test)

const magic = Uint8Array.of(0x4b, 0x4b, 0x57, 0x52)
const sections = Array.from({ length: 32 }, (_unused, tag) => ({
  tag,
  bytes: Uint8Array.from({ length: 1_024 }, (_empty, index) => (index + tag) & 0xff),
}))
const encoded = serializeEnvelope({ magic, payloadVersion: 1, packageHeader: new Uint8Array(16), sections })
let sink = 0

benchmark('wire envelope (sections = 32, bytes = 32,768)', async ({ bench }) => {
  await bench.compare(
    bench('encode', () => {
      sink ^= serializeEnvelope({ magic, payloadVersion: 1, packageHeader: new Uint8Array(16), sections }).byteLength
    }),
    bench('decode', () => {
      sink ^= deserializeEnvelope(encoded, magic, failureFactories).sections.length
    }),
  )
})

const format = artifactFormat({
  name: 'bench',
  magic,
  payloadVersion: 1,
  kindTags: { only: 1 },
  sectionTags: sections.map((section) => section.tag),
  parseError: (_code, detail) => new WireInvalidInputError('INVALID_ARGUMENT', detail),
  serializationCodes: {
    INVALID_ARGUMENT: 'INVALID_ARGUMENT',
    INVALID_STRING: 'INVALID_ARGUMENT',
    INVALID_CODEC_RESULT: 'INVALID_ARGUMENT',
    NON_INJECTIVE_CODEC: 'INVALID_ARGUMENT',
  },
  invalidInputError: (code: 'INVALID_ARGUMENT', detail) => new WireInvalidInputError(code, detail),
})
const payload = { packageHeader: new Uint8Array(16), sections }
const retainedTags = new Set(sections.map((section) => section.tag))
const retainKnown = { retainSection: (tag: number) => retainedTags.has(tag) }

benchmark('artifactFormat (sections = 32, bytes = 32,768)', async ({ bench }) => {
  await bench.compare(
    bench('serializeEnvelope', () => {
      sink ^= serializeEnvelope({ magic, payloadVersion: 1, ...payload }).byteLength
    }),
    bench('format.serialize', () => {
      sink ^= format.serialize(() => payload).byteLength
    }),
    bench('deserializeEnvelope', () => {
      sink ^= deserializeEnvelope(encoded, magic, failureFactories, retainKnown).sections.length
    }),
    bench('format.deserialize', () => {
      sink ^= format.deserialize(encoded).sections.length
    }),
  )
})

const uint32Values = Array.from({ length: 100_000 }, (_unused, index) => index)

benchmark('encodeInjectiveElements (codec = uint32Codec, values = 100,000)', async ({ bench }) => {
  await bench.compare(
    bench('encodeElements', () => {
      sink ^= encodeElements(uint32Values, uint32Codec).byteLength
    }),
    bench('encodeInjectiveElements', () => {
      sink ^= encodeInjectiveElements(uint32Values, uint32Codec).byteLength
    }),
  )
})

void sink
