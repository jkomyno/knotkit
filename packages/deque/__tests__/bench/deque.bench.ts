import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { DEQUE_KINDS, __DEQUE_LAYOUTS } from '../../src'

const sink = benchmarkSink()

const BENCH_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const QUADRATIC_BASELINE_OPTIONS = { ...BENCH_OPTIONS, iterations: 10, warmupIterations: 1 } as const

function integers(length: number): Float64Array {
  const values = new Float64Array(length)
  let state = 0x5eed
  for (let index = 0; index < length; index += 1) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    values[index] = state >>> 12
  }
  return values
}

function cursorQueueStream(values: Float64Array): number {
  const queue = new Int32Array(values.length)
  let head = 0
  let tail = 0
  let checksum = 0
  for (const value of values) {
    queue[tail] = value
    tail += 1
  }
  while (head < tail) {
    checksum += queue[head]
    head += 1
  }
  return checksum
}

for (const length of [1_000, 100_000]) {
  const values = integers(length)

  test(`first-in first-out stream (N = ${length.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      ...DEQUE_KINDS.map((kind) =>
        bench(kind, () => {
          const deque = __DEQUE_LAYOUTS[kind]()
          let checksum = 0
          for (const value of values) {
            deque.pushBack(value)
          }
          while (deque.size > 0) {
            checksum += deque.popFront()
          }
          sink[0] = checksum
        }),
      ),
      bench('Array push/shift', () => {
        const queue: number[] = []
        let checksum = 0
        for (const value of values) {
          queue.push(value)
        }
        while (queue.length > 0) {
          checksum += queue.shift()!
        }
        sink[0] = checksum
      }),
      bench('pre-sized Int32Array cursors', () => {
        sink[0] = cursorQueueStream(values)
      }),
      length > 1_000 ? QUADRATIC_BASELINE_OPTIONS : BENCH_OPTIONS,
    )
  })
}

const WINDOW = 1_000
const STREAM = integers(100_000)

test(`sliding-window sum (window = ${WINDOW.toLocaleString()}, N = ${STREAM.length.toLocaleString()})`, async ({
  bench,
}) => {
  await bench.compare(
    ...DEQUE_KINDS.map((kind) =>
      bench(kind, () => {
        const window = __DEQUE_LAYOUTS[kind]({ capacity: WINDOW })
        let sum = 0
        let checksum = 0
        for (const value of STREAM) {
          sum += value
          const evicted = window.pushBack(value)
          if (evicted !== undefined) {
            sum -= evicted
          }
          checksum += sum
        }
        sink[0] = checksum
      }),
    ),
    bench('Array push/shift', () => {
      const window: number[] = []
      let sum = 0
      let checksum = 0
      for (const value of STREAM) {
        sum += value
        window.push(value)
        if (window.length > WINDOW) {
          sum -= window.shift()!
        }
        checksum += sum
      }
      sink[0] = checksum
    }),
    BENCH_OPTIONS,
  )
})

test(`both-ends traffic (N = ${STREAM.length.toLocaleString()})`, async ({ bench }) => {
  await bench.compare(
    ...DEQUE_KINDS.map((kind) =>
      bench(kind, () => {
        const deque = __DEQUE_LAYOUTS[kind]()
        let checksum = 0
        for (let index = 0; index < STREAM.length; index += 1) {
          const value = STREAM[index]
          if (index % 2 === 0) {
            deque.pushFront(value)
          } else {
            deque.pushBack(value)
          }
          if (index % 3 === 2) {
            checksum += index % 6 === 2 ? deque.popBack() : deque.popFront()
          }
        }
        sink[0] = checksum + deque.size
      }),
    ),
    bench('Array unshift/push/pop/shift', () => {
      const deque: number[] = []
      let checksum = 0
      for (let index = 0; index < STREAM.length; index += 1) {
        const value = STREAM[index]
        if (index % 2 === 0) {
          deque.unshift(value)
        } else {
          deque.push(value)
        }
        if (index % 3 === 2) {
          checksum += index % 6 === 2 ? deque.pop()! : deque.shift()!
        }
      }
      sink[0] = checksum + deque.length
    }),
    QUADRATIC_BASELINE_OPTIONS,
  )
})

const ITERATED = 100_000

test(`full iteration (N = ${ITERATED.toLocaleString()})`, async ({ bench }) => {
  const items = integers(ITERATED)
  const array = [...items]
  const deques = DEQUE_KINDS.map((kind) => [kind, __DEQUE_LAYOUTS[kind]({ items })] as const)

  await bench.compare(
    ...deques.map(([kind, deque]) =>
      bench(kind, () => {
        let checksum = 0
        for (const value of deque) {
          checksum += value
        }
        sink[0] = checksum
      }),
    ),
    bench('Array', () => {
      let checksum = 0
      for (const value of array) {
        checksum += value
      }
      sink[0] = checksum
    }),
    BENCH_OPTIONS,
  )
})
