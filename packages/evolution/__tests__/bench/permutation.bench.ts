import { benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { inversionMutation, orderCrossover, rotateLeftMutation, rotateRightMutation, swapMutation } from '../../src'
import { BENCH_OPTIONS, sink, LARGE_BENCH_OPTIONS, permutation, SEED } from './bench-support'

const benchmark = benchmarkTest(test)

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
    benchmark('crossover and mutation operators', async ({ bench }) => {
      await bench.compare(
        bench('orderCrossover', () => {
          const [left, right] = orderCrossover(parent, otherParent, cut)

          sink[0] = left.length + right.length
        }),
        bench('swapMutation', () => {
          sink[0] = swapMutation(parent, first, second).length
        }),
        bench('inversionMutation', () => {
          sink[0] = inversionMutation(parent, first, second).length
        }),
        bench('rotateLeftMutation', () => {
          sink[0] = rotateLeftMutation(parent, first, second).length
        }),
        bench('rotateRightMutation', () => {
          sink[0] = rotateRightMutation(parent, first, second).length
        }),
        options,
      )
    })
  })
}
