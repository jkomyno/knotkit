import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { uint32Codec } from 'knotkit/wire'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS, type SegmentedTrie, type SegmentedTrieEntry } from '../../src'
import {
  deserializeSegmentedTrie,
  deserializeSegmentedTrieJson,
  serializeSegmentedTrie,
  serializeSegmentedTrieJson,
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
  time: 7_000,
} as const

const LARGE_DESERIALIZE_OPTIONS = {
  ...LARGE_OPTIONS,
  time: 8_000,
} as const

const SIZE_OPTIONS = {
  iterations: 100,
  time: 250,
  warmupIterations: 10,
  warmupTime: 50,
} as const

function makeEntries(size: number, seed: number): readonly SegmentedTrieEntry<number>[] {
  const random = splitmix32(seed)

  return Array.from({ length: size }, (_, index) => ({
    segments: [`group-${Math.floor(random() * 64)}`, `family-${Math.floor(random() * 256)}`, `entry-${index}`],
    value: Math.floor(random() * 0x1_0000_0000),
  }))
}

for (const kind of SEGMENTED_TRIE_KINDS) {
  const create = __SEGMENTED_TRIE_LAYOUTS[kind]

  for (const size of [1_000, 10_000]) {
    const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS
    const deserializeOptions = size === 1_000 ? SMALL_DESERIALIZE_OPTIONS : LARGE_DESERIALIZE_OPTIONS
    const inputs: readonly SegmentedTrie<number>[] = Array.from({ length: INPUT_COUNT }, (_, inputIndex) =>
      create(makeEntries(size, 0x7a1e_0000 + size + inputIndex)),
    )
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeSegmentedTrieJson(input)))
    const binaryInputs = inputs.map((input) => serializeSegmentedTrie(input, uint32Codec))
    const sizeRatios = binaryInputs.map((bytes, index) => bytes.byteLength / utf8.encode(jsonInputs[index]).byteLength)
    const maximumSizeRatio = Math.max(...sizeRatios)

    assert.ok(maximumSizeRatio <= 0.5)
    let inputIndex = 0

    benchmark(`serialize formats (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench.compare(
        bench(`serialize JSON (kind = ${kind}, N = ${size})`, () => {
          const json = JSON.stringify(serializeSegmentedTrieJson(inputs[inputIndex]))

          inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
          sink[0] = json.length
        }),
        bench(`serialize binary (kind = ${kind}, N = ${size})`, () => {
          const bytes = serializeSegmentedTrie(inputs[inputIndex], uint32Codec)

          inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
          sink[0] = bytes.byteLength
        }),
        options,
      )
    })

    benchmark(`deserialize formats (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench.compare(
        bench(`deserialize JSON (kind = ${kind}, N = ${size})`, () => {
          const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
          const restored = deserializeSegmentedTrieJson(parsed)

          inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
          sink[0] = restored.size
        }),
        bench(`deserialize binary (kind = ${kind}, N = ${size})`, () => {
          const restored = deserializeSegmentedTrie(binaryInputs[inputIndex], { codec: uint32Codec })

          inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
          sink[0] = restored.size
        }),
        deserializeOptions,
      )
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
