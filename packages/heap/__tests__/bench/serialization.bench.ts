import { splitmix32 } from '@knotkit/prng'
import { bench } from 'vitest'
import {
  BINARY_HEAP_LAYOUTS,
  BINARY_PRIORITY_QUEUE_LAYOUTS,
  K_HEAP_LAYOUTS,
  K_PRIORITY_QUEUE_LAYOUTS,
  type Heap,
  type PriorityQueue,
  deserializeHeapJson,
  deserializePriorityQueueJson,
  numberOrder,
  serializeHeapJson,
  serializePriorityQueueJson,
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

const isNumber = (value: unknown): value is number => typeof value === 'number'

interface HeapLayout {
  readonly kind: string
  readonly create: (values: readonly number[]) => Heap<number>
}

interface PriorityQueueLayout {
  readonly kind: string
  readonly create: (entries: readonly (readonly [number, number])[]) => PriorityQueue<number, number>
}

const heapLayouts: readonly HeapLayout[] = [
  ...Object.entries(BINARY_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create(numberOrder, values),
  })),
  ...Object.entries(K_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create(4, numberOrder, values),
  })),
]

const priorityQueueLayouts: readonly PriorityQueueLayout[] = [
  ...Object.entries(BINARY_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, number])[]) => create(numberOrder, entries),
  })),
  ...Object.entries(K_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, number])[]) => create(4, numberOrder, entries),
  })),
]

function randomValues(size: number, seed: number): readonly number[] {
  const random = splitmix32(seed)

  return Array.from({ length: size }, () => Math.floor(random() * 0x1_0000_0000))
}

for (const size of [1_000, 10_000]) {
  const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS

  for (const layout of heapLayouts) {
    const inputs = Array.from({ length: INPUT_COUNT }, (_, inputIndex) =>
      layout.create(randomValues(size, 0x4ea9_0000 + size + inputIndex)),
    )
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeHeapJson(input)))
    let inputIndex = 0

    bench(
      `serialize JSON (kind = ${layout.kind}, N = ${size})`,
      () => {
        const json = JSON.stringify(serializeHeapJson(inputs[inputIndex]))
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = json.length
      },
      options,
    )

    bench(
      `deserialize JSON (kind = ${layout.kind}, N = ${size})`,
      () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeHeapJson(parsed, numberOrder, { isElement: isNumber })
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = restored.size
      },
      options,
    )
  }

  for (const layout of priorityQueueLayouts) {
    const inputs = Array.from({ length: INPUT_COUNT }, (_, inputIndex) => {
      const values = randomValues(size, 0x9a17_0000 + size + inputIndex)
      const entries = values.map((key, value) => [key, value] as const)

      return layout.create(entries)
    })
    const jsonInputs = inputs.map((input) => JSON.stringify(serializePriorityQueueJson(input)))
    let inputIndex = 0

    bench(
      `serialize JSON (kind = ${layout.kind}, N = ${size})`,
      () => {
        const json = JSON.stringify(serializePriorityQueueJson(inputs[inputIndex]))
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = json.length
      },
      options,
    )

    bench(
      `deserialize JSON (kind = ${layout.kind}, N = ${size})`,
      () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializePriorityQueueJson(parsed, numberOrder, {
          isKey: isNumber,
          isValue: isNumber,
        })
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = restored.size
      },
      options,
    )
  }
}
