import { splitmix32 } from '@knotkit/prng'
import { bench } from 'vitest'
import {
  GROWABLE_DISJOINT_SET_LAYOUTS,
  type GrowableDisjointSet,
  type IndexedDisjointSet,
  deserializeDisjointSetJson,
  indexedDisjointSet,
  serializeDisjointSetJson,
} from 'src'

const benchmarkSink = new Float64Array(1)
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

interface Layout {
  readonly kind: string
  readonly create: (size: number) => SerializableDisjointSet
}

type SerializableDisjointSet = GrowableDisjointSet<number> | IndexedDisjointSet

const growableLayouts: readonly Layout[] = Object.entries(GROWABLE_DISJOINT_SET_LAYOUTS).map(([kind, create]) => ({
  kind,
  create: (size) => create(Array.from({ length: size }, (_, index) => index)),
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

function serialize(set: SerializableDisjointSet) {
  return set.kind === 'indexed' ? serializeDisjointSetJson(set) : serializeDisjointSetJson(set)
}

for (const size of [1_000, 10_000]) {
  const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS

  for (const layout of layouts) {
    const inputs = makeInputs(layout, size)
    const jsonInputs = inputs.map((input) => JSON.stringify(serialize(input)))
    let inputIndex = 0

    bench(
      `serialize JSON (kind = ${layout.kind}, N = ${size})`,
      () => {
        const json = JSON.stringify(serialize(inputs[inputIndex]))
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = json.length
      },
      options,
    )

    bench(
      `deserialize JSON (kind = ${layout.kind}, N = ${size})`,
      () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeDisjointSetJson(parsed)
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = restored.size + restored.setCount
      },
      options,
    )
  }
}
