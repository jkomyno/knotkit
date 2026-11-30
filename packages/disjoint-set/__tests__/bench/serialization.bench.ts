import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { uint32Codec } from 'knotkit/wire'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  __GROWABLE_DISJOINT_SET_LAYOUTS,
  type GrowableDisjointSet,
  type GrowableDisjointSetFactory,
  type IndexedDisjointSet,
  indexedDisjointSet,
} from '../../src'
import {
  deserializeDisjointSet,
  deserializeDisjointSetJson,
  serializeDisjointSet,
  serializeDisjointSetJson,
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

const SIZE_OPTIONS = {
  iterations: 100,
  time: 250,
  warmupIterations: 10,
  warmupTime: 50,
} as const

interface Layout {
  readonly kind: string
  readonly create: (size: number) => SerializableDisjointSet
  readonly growableFactory?: GrowableDisjointSetFactory
}

type SerializableDisjointSet = GrowableDisjointSet<number> | IndexedDisjointSet

const growableLayouts: readonly Layout[] = Object.entries(__GROWABLE_DISJOINT_SET_LAYOUTS).map(([kind, create]) => ({
  kind,
  create: (size) => create(Array.from({ length: size }, (_, index) => index)),
  growableFactory: create,
}))

const layouts: readonly Layout[] = [{ kind: 'indexed', create: indexedDisjointSet }, ...growableLayouts]

function makeInputs(layout: Layout, size: number): readonly SerializableDisjointSet[] {
  return Array.from({ length: INPUT_COUNT }, (_, inputIndex) => {
    const set = layout.create(size)
    const random = splitmix32(0x51a1_0000 + size + inputIndex)

    for (let index = 1; index < size; index += 1) {
      if (random() < 0.8) {
        set.unite(index, Math.floor(random() * index))
      }
    }

    return set
  })
}

function makeBinaryInputs(layout: Layout, size: number): readonly SerializableDisjointSet[] {
  if (layout.growableFactory === undefined) {
    return makeInputs(layout, size)
  }

  const create = layout.growableFactory

  return Array.from({ length: INPUT_COUNT }, (_input, inputIndex) => {
    const elements = Array.from({ length: size }, (_element, index) => 0x8000_0000 + inputIndex * size + index)
    const set = create(elements)
    const random = splitmix32(0x51a1_0000 + size + inputIndex)

    for (let index = 1; index < size; index += 1) {
      if (random() < 0.8) {
        set.unite(elements[index], elements[Math.floor(random() * index)])
      }
    }

    return set
  })
}

function serialize(set: SerializableDisjointSet) {
  return set.kind === 'indexed' ? serializeDisjointSetJson(set) : serializeDisjointSetJson(set)
}

function serializeBinary(set: SerializableDisjointSet): Uint8Array {
  return set.kind === 'indexed' ? serializeDisjointSet(set) : serializeDisjointSet(set, uint32Codec)
}

function deserializeBinary(layout: Layout, bytes: Uint8Array): SerializableDisjointSet {
  return layout.growableFactory === undefined
    ? deserializeDisjointSet(bytes)
    : deserializeDisjointSet(bytes, { codec: uint32Codec, create: layout.growableFactory })
}

for (const size of [1_000, 10_000]) {
  const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS

  for (const layout of layouts) {
    const inputs = makeInputs(layout, size)
    const jsonInputs = inputs.map((input) => JSON.stringify(serialize(input)))
    const binaryStructures = makeBinaryInputs(layout, size)
    const binaryInputs = binaryStructures.map(serializeBinary)
    const jsonByteLengths = binaryStructures.map((input) => utf8.encode(JSON.stringify(serialize(input))).byteLength)
    const sizeRatios = binaryInputs.map((bytes, index) => bytes.byteLength / jsonByteLengths[index])
    const maximumSizeRatio = Math.max(...sizeRatios)

    assert.ok(maximumSizeRatio <= 0.5)
    let inputIndex = 0

    benchmark(`serialize JSON (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize JSON (kind = ${layout.kind}, N = ${size})`, () => {
        const json = JSON.stringify(serialize(inputs[inputIndex]))

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = json.length
      }).run(options)
    })

    benchmark(`deserialize JSON (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize JSON (kind = ${layout.kind}, N = ${size})`, () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeDisjointSetJson(parsed)

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size + restored.setCount
      }).run(options)
    })

    benchmark(`serialize binary (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize binary (kind = ${layout.kind}, N = ${size})`, () => {
        const bytes = serializeBinary(binaryStructures[inputIndex])

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = bytes.byteLength
      }).run(options)
    })

    benchmark(`deserialize binary (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize binary (kind = ${layout.kind}, N = ${size})`, () => {
        const restored = deserializeBinary(layout, binaryInputs[inputIndex])

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size + restored.setCount
      }).run(options)
    })

    benchmark(
      `size binary / JSON (kind = ${layout.kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`,
      async ({ bench }) => {
        await bench(`size binary / JSON (kind = ${layout.kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`, () => {
          sink[0] = maximumSizeRatio
        }).run(SIZE_OPTIONS)
      },
    )
  }
}
