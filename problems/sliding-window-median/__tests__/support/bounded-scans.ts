import type { FrequencyTable } from 'knotkit/frequency-table'
import { layoutRows } from 'knotkit/testing'
import { FREQUENCY_TABLE_KINDS, FREQUENCY_TABLE_PRESETS } from '../../src/injectables'

export interface BoundedWindow {
  readonly keys: Uint32Array
  readonly keyCount: number
  readonly width: number
  readonly output: Uint32Array
}

export function boundedWindow(keys: Uint32Array, keyCount: number, width: number): BoundedWindow {
  if (!Number.isInteger(keyCount) || keyCount < 1 || keyCount > 65536) {
    throw new RangeError('benchmark key count must be in 1..65536')
  }

  if (!Number.isInteger(width) || width < 1 || width > 0xffff_ffff) {
    throw new RangeError('window width must be a positive uint32')
  }

  if (keys.some((key) => key >= keyCount)) {
    throw new RangeError('key outside benchmark domain')
  }

  return { keys, keyCount, width, output: new Uint32Array(Math.max(0, keys.length - width + 1)) }
}

function lowerMedianRank(width: number): number {
  return Math.floor((width - 1) / 2)
}

export function histogramScan({ keys, keyCount, width, output }: BoundedWindow): () => void {
  const counts = new Uint32Array(keyCount)
  const rank = lowerMedianRank(width)

  return () => {
    counts.fill(0)

    for (let i = 0; i < keys.length; i++) {
      if (i >= width) {
        counts[keys[i - width]]--
      }

      counts[keys[i]]++

      if (i + 1 >= width) {
        let key = 0
        let remaining = rank

        while (counts[key] <= remaining) {
          remaining -= counts[key]
          key++
        }

        output[i + 1 - width] = key
      }
    }
  }
}

export function fenwickScan({ keys, keyCount, width, output }: BoundedWindow): () => void {
  const counts = new Uint32Array(keyCount + 1)
  const top = 2 ** Math.floor(Math.log2(keyCount))
  const rank = lowerMedianRank(width)

  function change(key: number, delta: number): void {
    for (let i = key + 1; i <= keyCount; i += i & -i) {
      counts[i] += delta
    }
  }

  return () => {
    counts.fill(0)

    for (let i = 0; i < keys.length; i++) {
      if (i >= width) {
        change(keys[i - width], -1)
      }

      change(keys[i], 1)

      if (i + 1 >= width) {
        let key = 0
        let remaining = rank

        for (let jump = top; jump > 0; jump >>>= 1) {
          const next = key + jump

          if (next <= keyCount && counts[next] <= remaining) {
            remaining -= counts[next]
            key = next
          }
        }

        output[i + 1 - width] = key
      }
    }
  }
}

export function simdScan(module: WebAssembly.Module, { keys, keyCount, width, output }: BoundedWindow): () => void {
  let leaves = 4
  let shift = 0

  while (leaves < keyCount) {
    leaves *= 4
    shift += 2
  }

  const inputOffset = ((leaves - 1) / 3) * 16
  const outputOffset = inputOffset + keys.byteLength
  const byteLength = outputOffset + output.byteLength

  if (byteLength > 0xffff_ffff) {
    throw new RangeError('benchmark exceeds wasm32 address space')
  }

  const memory = new WebAssembly.Memory({ initial: Math.ceil(byteLength / 65536) })
  const { scan } = new WebAssembly.Instance(module, { env: { memory } }).exports

  if (typeof scan !== 'function') {
    throw new Error('missing Wasm scan export')
  }

  const inputView = new Uint32Array(memory.buffer, inputOffset, keys.length)
  const outputView = new Uint32Array(memory.buffer, outputOffset, output.length)

  return () => {
    inputView.set(keys)
    scan(inputOffset, keys.length, width, shift, outputOffset)
    output.set(outputView)
  }
}

export function frequencyTableScan(
  create: (capacity: number) => Pick<FrequencyTable, 'add' | 'at' | 'clear'>,
  { keys, keyCount, width, output }: BoundedWindow,
): () => void {
  const table = create(keyCount)
  const rank = lowerMedianRank(width)

  return () => {
    table.clear()

    for (let i = 0; i < keys.length; i++) {
      if (i >= width) {
        table.add(keys[i - width], -1)
      }

      table.add(keys[i])

      if (i + 1 >= width) {
        output[i + 1 - width] = table.at(rank)
      }
    }
  }
}

export function boundedScans(
  module: WebAssembly.Module,
  sample: BoundedWindow,
): ReadonlyArray<readonly [string, () => () => void]> {
  return [
    ['histogram', () => histogramScan(sample)],
    ['fenwick', () => fenwickScan(sample)],
    ...layoutRows(FREQUENCY_TABLE_KINDS, FREQUENCY_TABLE_PRESETS).map(
      ([kind, create]) => [`public-${kind}`, () => frequencyTableScan(create, sample)] as const,
    ),
    ['simd', () => simdScan(module, sample)],
  ]
}
