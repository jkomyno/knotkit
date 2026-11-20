import { numberOrder } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, layoutRows } from 'knotkit/testing'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS } from '../../src'
import { test } from 'vitest'

const sink = benchmarkSink()
const random = splitmix32(42)
const size = 8192
const positions = Array.from({ length: 1024 }, () => Math.floor(random() * size))
const keys = Array.from({ length: size }, (_, i) => i)
test('at (size = 8192, reads = 1024)', async ({ bench }) => {
  const baseline = bench('sorted array', () => {
    let sum = 0
    for (const position of positions) {
      sum += keys[position]
    }
    sink[0] = sum
  })
  const rows = layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS).map(([kind, create]) => {
    const map = create<number, number>(numberOrder)
    for (const key of keys) {
      map.set(key, key)
    }
    return bench(kind, () => {
      let sum = 0
      for (const position of positions) {
        sum += map.at(position)[0]
      }
      sink[0] = sum
    })
  })
  await bench.compare(baseline, ...rows)
})
