import { test } from 'vitest'

import { deserializeEnvelope, encodeElements, encodeInjectiveElements, serializeEnvelope, uint32Codec } from '../../src'

import { failureFactories } from '../test-support'

const magic = Uint8Array.of(0x4b, 0x4b, 0x57, 0x52)
const sections = Array.from({ length: 32 }, (_unused, tag) => ({
  tag,
  bytes: Uint8Array.from({ length: 1_024 }, (_empty, index) => (index + tag) & 0xff),
}))
const encoded = serializeEnvelope({ magic, payloadVersion: 1, packageHeader: new Uint8Array(16), sections })
let sink = 0

test('wire envelope (sections = 32, bytes = 32,768)', async ({ bench }) => {
  await bench.compare(
    bench('encode', () => {
      sink ^= serializeEnvelope({ magic, payloadVersion: 1, packageHeader: new Uint8Array(16), sections }).byteLength
    }),
    bench('decode', () => {
      sink ^= deserializeEnvelope(encoded, magic, failureFactories).sections.length
    }),
  )
})

const uint32Values = Array.from({ length: 100_000 }, (_unused, index) => index)

test('encodeInjectiveElements (codec = uint32Codec, values = 100,000)', async ({ bench }) => {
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
