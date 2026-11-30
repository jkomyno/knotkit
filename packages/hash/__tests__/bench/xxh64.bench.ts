import { benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { xxh64 } from '../../src'
import createReferenceXxh64 from 'xxhash-wasm'

const benchmark = benchmarkTest(test)

const SEED = 0x0123_4567_89ab_cdefn
const TARGET_BYTES_PER_SAMPLE = 64 * 1_024
const CHUNK_SIZE = 1_024
const benchmarkDigestSink = new BigUint64Array(1)
const benchmarkWordSink = new Uint32Array(2)
const knotkit = xxh64(SEED)
const reference = await createReferenceXxh64()

const benchOptions = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

function makeInput(length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, index) => (index * 31 + 17) & 0xff)
}

for (const byteLength of [8, 1_024, 65_536]) {
  const input = makeInput(byteLength)
  const hashesPerSample = Math.max(1, Math.floor(TARGET_BYTES_PER_SAMPLE / byteLength))

  benchmark(
    `one-shot bytes (${byteLength.toLocaleString()} bytes x ${hashesPerSample.toLocaleString()})`,
    async ({ bench }) => {
      await bench.compare(
        bench('knotkit/hash bytes', () => {
          let digest = 0n

          for (let index = 0; index < hashesPerSample; index += 1) {
            digest ^= knotkit.bytes(input)
          }

          benchmarkDigestSink[0] = digest
        }),
        bench('knotkit/hash bytesInto', () => {
          for (let index = 0; index < hashesPerSample; index += 1) {
            knotkit.bytesInto(input, benchmarkWordSink)
          }
        }),
        bench('xxhash-wasm h64Raw', () => {
          let digest = 0n

          for (let index = 0; index < hashesPerSample; index += 1) {
            digest ^= reference.h64Raw(input, SEED)
          }

          benchmarkDigestSink[0] = digest
        }),
        benchOptions,
      )
    },
  )
}

benchmark(
  `incremental bytes (${TARGET_BYTES_PER_SAMPLE.toLocaleString()} bytes in ${CHUNK_SIZE}-byte chunks)`,
  async ({ bench }) => {
    const input = makeInput(TARGET_BYTES_PER_SAMPLE)

    await bench.compare(
      bench('knotkit/hash create/update/digest', () => {
        const state = knotkit.create()

        for (let offset = 0; offset < input.length; offset += CHUNK_SIZE) {
          state.update(input.subarray(offset, offset + CHUNK_SIZE))
        }

        benchmarkDigestSink[0] = state.digest()
      }),
      bench('xxhash-wasm create64/update/digest', () => {
        const state = reference.create64(SEED)

        for (let offset = 0; offset < input.length; offset += CHUNK_SIZE) {
          state.update(input.subarray(offset, offset + CHUNK_SIZE))
        }

        benchmarkDigestSink[0] = state.digest()
      }),
      benchOptions,
    )
  },
)
