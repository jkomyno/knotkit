import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import {
  type ScalarSketch,
  SKETCH_KINDS,
  uint32CountMinSketch,
  uint32HyperLogLog,
  uint32MinHash,
  uint32SplitBlockBloomFilter,
} from '../../src'
import { deserializeScalarSketchJson, serializeScalarSketchJson } from '../../src/wire'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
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

const MINHASH_SMALL_DESERIALIZE_OPTIONS = {
  ...SMALL_OPTIONS,
  time: 18_000,
} as const

type SketchFactory = (size: number, values: readonly number[]) => ScalarSketch

function fill<T extends { readonly update: (value: number) => unknown }>(sketch: T, values: readonly number[]): T {
  for (const value of values) {
    sketch.update(value)
  }

  return sketch
}

const factories: Readonly<Record<(typeof SKETCH_KINDS)[number], SketchFactory>> = {
  'split-block-bloom-filter': (size, values) =>
    fill(
      uint32SplitBlockBloomFilter({ expectedEntries: size, targetFalsePositiveProbability: 0.01, seed: 7n }),
      values,
    ),
  hyperloglog: (size, values) => fill(uint32HyperLogLog({ precision: size === 1_000 ? 10 : 14, seed: 7n }), values),
  'count-min-sketch': (size, values) =>
    fill(uint32CountMinSketch({ epsilon: size === 1_000 ? 0.01 : 0.002, confidence: 0.99, seed: 7n }), values),
  minhash: (size, values) => fill(uint32MinHash({ signatureSize: size === 1_000 ? 128 : 512, seed: 7n }), values),
}

function randomValues(size: number, seed: number): readonly number[] {
  const random = splitmix32(seed)

  return Array.from({ length: size }, () => Math.floor(random() * 0x1_0000_0000))
}

for (const kind of SKETCH_KINDS) {
  const create = factories[kind]

  for (const size of [1_000, 10_000]) {
    const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS
    const deserializeOptions = kind === 'minhash' && size === 1_000 ? MINHASH_SMALL_DESERIALIZE_OPTIONS : options
    const inputs = Array.from({ length: INPUT_COUNT }, (_, inputIndex) =>
      create(size, randomValues(size, 0x5ca1_0000 + size + inputIndex)),
    )
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeScalarSketchJson(input)))

    let inputIndex = 0

    benchmark(`serialize JSON (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize JSON (kind = ${kind}, N = ${size})`, () => {
        const json = JSON.stringify(serializeScalarSketchJson(inputs[inputIndex]))

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = json.length
      }).run(options)
    })

    benchmark(`deserialize JSON (kind = ${kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize JSON (kind = ${kind}, N = ${size})`, () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeScalarSketchJson(parsed)

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.stateByteLength
      }).run(deserializeOptions)
    })
  }
}
