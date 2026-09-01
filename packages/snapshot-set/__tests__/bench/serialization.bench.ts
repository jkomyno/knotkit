import { splitmix32 } from '@knotkit/prng'
import { bench } from 'vitest'
import {
  type SnapshotSet,
  SNAPSHOT_SET_KINDS,
  deserializeSnapshotSetJson,
  serializeSnapshotSetJson,
  snapshotSet,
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

const SMALL_DESERIALIZE_OPTIONS = {
  ...SMALL_OPTIONS,
  time: 10_000,
} as const

const LARGE_DESERIALIZE_OPTIONS = {
  ...LARGE_OPTIONS,
  time: 15_000,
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

for (const kind of SNAPSHOT_SET_KINDS) {
  for (const size of [1_000, 10_000]) {
    const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS
    const deserializeOptions = size === 1_000 ? SMALL_DESERIALIZE_OPTIONS : LARGE_DESERIALIZE_OPTIONS
    const inputs = makeInputs(size)
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeSnapshotSetJson(input)))
    let inputIndex = 0

    bench(
      `serialize JSON (kind = ${kind}, N = ${size})`,
      () => {
        const json = JSON.stringify(serializeSnapshotSetJson(inputs[inputIndex]))
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = json.length
      },
      options,
    )

    bench(
      `deserialize JSON (kind = ${kind}, N = ${size})`,
      () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeSnapshotSetJson(parsed)
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = restored.size
      },
      deserializeOptions,
    )
  }
}
