import { splitmix32 } from '@knotkit/prng'
import { bench } from 'vitest'
import {
  SEGMENTED_TRIE_KINDS,
  SEGMENTED_TRIE_LAYOUTS,
  type SegmentedTrie,
  type SegmentedTrieEntry,
  deserializeSegmentedTrieJson,
  serializeSegmentedTrieJson,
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
  time: 7_000,
} as const

const LARGE_DESERIALIZE_OPTIONS = {
  ...LARGE_OPTIONS,
  time: 8_000,
} as const

function makeEntries(size: number, seed: number): readonly SegmentedTrieEntry<number>[] {
  const random = splitmix32(seed)

  return Array.from({ length: size }, (_, index) => ({
    segments: [`group-${Math.floor(random() * 64)}`, `family-${Math.floor(random() * 256)}`, `entry-${index}`],
    value: Math.floor(random() * 0x1_0000_0000),
  }))
}

for (const kind of SEGMENTED_TRIE_KINDS) {
  const create = SEGMENTED_TRIE_LAYOUTS[kind]

  for (const size of [1_000, 10_000]) {
    const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS
    const deserializeOptions = size === 1_000 ? SMALL_DESERIALIZE_OPTIONS : LARGE_DESERIALIZE_OPTIONS
    const inputs: readonly SegmentedTrie<number>[] = Array.from({ length: INPUT_COUNT }, (_, inputIndex) =>
      create(makeEntries(size, 0x7a1e_0000 + size + inputIndex)),
    )
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeSegmentedTrieJson(input)))
    let inputIndex = 0

    bench(
      `serialize JSON (kind = ${kind}, N = ${size})`,
      () => {
        const json = JSON.stringify(serializeSegmentedTrieJson(inputs[inputIndex]))
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = json.length
      },
      options,
    )

    bench(
      `deserialize JSON (kind = ${kind}, N = ${size})`,
      () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeSegmentedTrieJson(parsed)
        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        benchmarkSink[0] = restored.size
      },
      deserializeOptions,
    )
  }
}
