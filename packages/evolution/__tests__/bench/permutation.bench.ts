import { bench, describe } from 'vitest'
import { inversionMutation, orderCrossover, rotateLeftMutation, rotateRightMutation, swapMutation } from 'src'
import { BENCH_OPTIONS, benchmarkSink, LARGE_BENCH_OPTIONS, permutation, SEED } from './bench-support'

const LENGTHS = [
  { length: 128, options: BENCH_OPTIONS },
  { length: 4_096, options: LARGE_BENCH_OPTIONS },
] as const

for (const { length, options } of LENGTHS) {
  const label = length.toLocaleString()
  const parent = permutation(length, SEED)
  const otherParent = permutation(length, SEED + 1)
  const first = Math.floor(length / 4)
  const second = Math.floor((length * 3) / 4)
  const cut = [first, second] as const

  describe(`permutation operators (length ${label}, one operator application per call)`, () => {
    bench(
      'orderCrossover',
      () => {
        const [left, right] = orderCrossover(parent, otherParent, cut)
        benchmarkSink[0] = left.length + right.length
      },
      options,
    )

    bench(
      'swapMutation',
      () => {
        benchmarkSink[0] = swapMutation(parent, first, second).length
      },
      options,
    )

    bench(
      'inversionMutation',
      () => {
        benchmarkSink[0] = inversionMutation(parent, first, second).length
      },
      options,
    )

    bench(
      'rotateLeftMutation',
      () => {
        benchmarkSink[0] = rotateLeftMutation(parent, first, second).length
      },
      options,
    )

    bench(
      'rotateRightMutation',
      () => {
        benchmarkSink[0] = rotateRightMutation(parent, first, second).length
      },
      options,
    )
  })
}
