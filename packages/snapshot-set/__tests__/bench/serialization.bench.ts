import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { uint32Codec } from 'knotkit/wire'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { type SnapshotSet, SNAPSHOT_SET_KINDS, snapshotSet } from '../../src'
import {
  deserializeSnapshotSet,
  deserializeSnapshotSetJson,
  serializeSnapshotSet,
  serializeSnapshotSetJson,
} from '../../src/wire'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const utf8 = new TextEncoder()
const INPUT_COUNT = 4

const SMALL_OPTIONS = {
  iterations: 200,
  time: 1_500,
  warmupIterations: 20,
  warmupTime: 250,
} as const

const LARGE_OPTIONS = {
  iterations: 50,
  time: 2_500,
  warmupIterations: 10,
  warmupTime: 250,
} as const

const SMALL_DESERIALIZE_OPTIONS = {
  ...SMALL_OPTIONS,
  time: 10_000,
} as const

const LARGE_DESERIALIZE_OPTIONS = {
  ...LARGE_OPTIONS,
  time: 15_000,
} as const

const SIZE_OPTIONS = {
  iterations: 100,
  time: 250,
  warmupIterations: 10,
  warmupTime: 50,
} as const

function makeInputs(size: number): readonly SnapshotSet<number>[] {
  const values = Array.from({ length: size }, (_, index) => index)

  return Array.from({ length: INPUT_COUNT }, (_, inputIndex) => {
    const set = snapshotSet(values)
    const random = splitmix32(0x5a90_0000 + size + inputIndex)

    set.createSnapshot()

    for (let round = 0; round < 3; round += 1) {
      for (let mutation = 0; mutation < Math.max(1, size >>> 3); mutation += 1) {
        const value = Math.floor(random() * size)

        if (!set.delete(value)) {
          set.add(value)
        }
      }

      set.createSnapshot()
    }

    return set
  })
}

function makeBinaryInputs(size: number): readonly SnapshotSet<number>[] {
  const values = Array.from({ length: size }, (_, index) => 0x8000_0000 + index)

  return Array.from({ length: INPUT_COUNT }, (_, inputIndex) => {
    const set = snapshotSet(values)
    const random = splitmix32(0x5a90_0000 + size + inputIndex)

    set.createSnapshot()

    for (let round = 0; round < 3; round += 1) {
      for (let mutation = 0; mutation < Math.max(1, size >>> 3); mutation += 1) {
        const value = values[Math.floor(random() * size)]

        if (!set.delete(value)) {
          set.add(value)
        }
      }

      set.createSnapshot()
    }

    return set
  })
}

for (const kind of SNAPSHOT_SET_KINDS) {
  for (const size of [1_000, 10_000]) {
    const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS
    const deserializeOptions = size === 1_000 ? SMALL_DESERIALIZE_OPTIONS : LARGE_DESERIALIZE_OPTIONS
    const inputs = makeInputs(size)
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeSnapshotSetJson(input)))
    const binaryStructures = makeBinaryInputs(size)
    const binaryInputs = binaryStructures.map((input) => serializeSnapshotSet(input, uint32Codec))
    const jsonByteLengths = binaryStructures.map(
      (input) => utf8.encode(JSON.stringify(serializeSnapshotSetJson(input))).byteLength,
    )
    const sizeRatios = binaryInputs.map((bytes, index) => bytes.byteLength / jsonByteLengths[index])
    const maximumSizeRatio = Math.max(...sizeRatios)

    assert.ok(maximumSizeRatio <= 0.5)
    let inputIndex = 0

    benchmark(`serialize JSON (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize JSON (kind = ${kind}, N = ${size})`, () => {
        const json = JSON.stringify(serializeSnapshotSetJson(inputs[inputIndex]))

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = json.length
      }).run(options)
    })

    benchmark(`deserialize JSON (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize JSON (kind = ${kind}, N = ${size})`, () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeSnapshotSetJson(parsed)

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size
      }).run(deserializeOptions)
    })

    benchmark(`serialize binary (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize binary (kind = ${kind}, N = ${size})`, () => {
        const bytes = serializeSnapshotSet(binaryStructures[inputIndex], uint32Codec)

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = bytes.byteLength
      }).run(options)
    })

    benchmark(`deserialize binary (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize binary (kind = ${kind}, N = ${size})`, () => {
        const restored = deserializeSnapshotSet(binaryInputs[inputIndex], { codec: uint32Codec })

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size
      }).run(deserializeOptions)
    })

    benchmark(
      `size binary / JSON (kind = ${kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`,
      async ({ bench }) => {
        await bench(`size binary / JSON (kind = ${kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`, () => {
          sink[0] = maximumSizeRatio
        }).run(SIZE_OPTIONS)
      },
    )
  }
}
