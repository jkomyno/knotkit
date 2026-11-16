import { xxh64 } from '@knotkit/hash'
import { serializeEnvelope } from '@knotkit/wire'
import { describe, test } from 'vitest'
import { type Artifact, contentAddressedStore } from 'src'
import { benchmarkSink } from '@knotkit/testing'
import { inMemoryBackend } from '../unit/helpers/in-memory-backend'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x43, 0x53)

/** A 4 KiB payload, the size class where hashing starts to matter more than framing. */
const payload = new Uint8Array(4_096).map((_, index) => index & 0xff)

const artifact: Artifact = {
  payloadVersion: 1,
  packageHeader: Uint8Array.of(1, 0, 0, 0),
  sections: [
    { tag: 1, bytes: payload },
    { tag: 2, bytes: Uint8Array.of(9, 9, 9, 9, 9, 9, 9, 9) },
  ],
}

const hash = (bytes: Uint8Array): string => {
  const hasher = xxh64()

  return hasher.encodeHex(hasher.bytes(bytes))
}

const ADDRESSES = 100
const sink = benchmarkSink()

const benchOptions = {
  iterations: 100,
  time: 0,
  warmupIterations: 10,
  warmupTime: 0,
} as const

describe(`addressOf (framings = ${ADDRESSES.toLocaleString()}, payload = 4 KiB)`, () => {
  const store = contentAddressedStore({ backend: inMemoryBackend(), hash, magic: MAGIC })

  test('framing plus content hash versus framing alone', async ({ bench }) => {
    await bench.compare(
      bench('addressOf', () => {
        let checksum = 0
        for (let index = 0; index < ADDRESSES; index += 1) {
          checksum += store.addressOf(artifact).length
        }
        sink[0] = checksum
      }),
      bench('serializeEnvelope alone', () => {
        let checksum = 0
        for (let index = 0; index < ADDRESSES; index += 1) {
          checksum += serializeEnvelope({ ...artifact, magic: MAGIC, integrity: true }).byteLength
        }
        sink[0] = checksum
      }),
      benchOptions,
    )
  })
})

describe(`add (writes per iteration = 1, payload = 4 KiB)`, () => {
  test('idempotent re-add versus a first write', async ({ bench }) => {
    const warm = inMemoryBackend()
    const warmStore = contentAddressedStore({ backend: warm, hash, magic: MAGIC })
    await warmStore.add(artifact)

    await bench.compare(
      bench('re-add an address already present', async () => {
        const address = await warmStore.add(artifact)
        sink[0] = address.length
      }),
      bench('first write into a fresh backend', async () => {
        const freshStore = contentAddressedStore({ backend: inMemoryBackend(), hash, magic: MAGIC })
        const address = await freshStore.add(artifact)
        sink[0] = address.length
      }),
      benchOptions,
    )
  })
})

describe(`get (reads = ${ADDRESSES.toLocaleString()}, payload = 4 KiB)`, () => {
  test('verified read versus an unverified backend read', async ({ bench }) => {
    const backend = inMemoryBackend()
    const store = contentAddressedStore({ backend, hash, magic: MAGIC })
    const address = await store.add(artifact)
    const framed = await backend.get(address)

    await bench.compare(
      bench('get (read, re-hash, decode)', async () => {
        let checksum = 0
        for (let index = 0; index < ADDRESSES; index += 1) {
          const envelope = await store.get(address)
          checksum += envelope?.sections.length ?? 0
        }
        sink[0] = checksum
      }),
      bench('backend.get alone, unverified', async () => {
        let checksum = 0
        for (let index = 0; index < ADDRESSES; index += 1) {
          checksum += (await backend.get(address))?.byteLength ?? 0
        }
        sink[0] = checksum + (framed?.byteLength ?? 0)
      }),
      benchOptions,
    )
  })
})
