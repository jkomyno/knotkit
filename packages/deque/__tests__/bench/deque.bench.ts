import Denque from 'denque'
import { benchmarkSink, benchmarkTest, type Bench } from 'knotkit/testing'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { DEQUE_KINDS, __DEQUE_LAYOUTS } from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()

const BENCH_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const QUADRATIC_BASELINE_OPTIONS = { ...BENCH_OPTIONS, iterations: 10, warmupIterations: 1 } as const

function checkedBench(bench: Bench, name: string, expected: number, run: () => number) {
  assert.strictEqual(run(), expected, name)
  return bench(name, () => {
    sink[0] = run()
  })
}

function appendChecksum(checksum: number, value: number): number {
  return (Math.imul(checksum, 31) + value) | 0
}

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
    checksum = appendChecksum(checksum, queue[head])
    head += 1
  }

  return checksum
}

for (const length of [1_000, 100_000]) {
  const values = integers(length)
  const expected = values.reduce(appendChecksum, 0)

  benchmark(`first-in first-out stream (N = ${length.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      ...DEQUE_KINDS.map((kind) =>
        checkedBench(bench, kind, expected, () => {
          const deque = __DEQUE_LAYOUTS[kind]()

          let checksum = 0

          for (const value of values) {
            deque.pushBack(value)
          }

          while (deque.size > 0) {
            checksum = appendChecksum(checksum, deque.popFront())
          }

          return checksum
        }),
      ),
      checkedBench(bench, 'Array push/shift', expected, () => {
        const queue: number[] = []

        let checksum = 0

        for (const value of values) {
          queue.push(value)
        }

        while (queue.length > 0) {
          checksum = appendChecksum(checksum, queue.shift()!)
        }

        return checksum
      }),
      checkedBench(bench, 'denque', expected, () => {
        const queue = new Denque<number>()

        let checksum = 0

        for (const value of values) {
          queue.push(value)
        }

        while (!queue.isEmpty()) {
          checksum = appendChecksum(checksum, queue.shift()!)
        }

        return checksum
      }),
      checkedBench(bench, 'pre-sized Int32Array cursors', expected, () => cursorQueueStream(values)),
      length > 1_000 ? QUADRATIC_BASELINE_OPTIONS : BENCH_OPTIONS,
    )
  })
}

const WINDOW = 1_000
const STREAM = integers(100_000)

function arraySlidingWindow(): number {
  const window: number[] = []

  let sum = 0
  let checksum = 0

  for (const value of STREAM) {
    sum += value

    if (window.push(value) > WINDOW) {
      sum -= window.shift()!
    }

    checksum += sum
  }

  return checksum
}

benchmark(
  `sliding-window sum (window = ${WINDOW.toLocaleString()}, N = ${STREAM.length.toLocaleString()})`,
  async ({ bench }) => {
    const expected = arraySlidingWindow()

    await bench.compare(
      ...DEQUE_KINDS.map((kind) =>
        checkedBench(bench, kind, expected, () => {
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

          return checksum
        }),
      ),
      checkedBench(bench, 'denque', expected, () => {
        const window = new Denque<number>()

        let sum = 0
        let checksum = 0

        for (const value of STREAM) {
          sum += value

          if (window.push(value) > WINDOW) {
            sum -= window.shift()!
          }

          checksum += sum
        }

        return checksum
      }),
      bench('Array push/shift', () => {
        sink[0] = arraySlidingWindow()
      }),
      BENCH_OPTIONS,
    )
  },
)

function arrayBothEnds(): number {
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
      checksum = appendChecksum(checksum, index % 6 === 2 ? deque.pop()! : deque.shift()!)
    }
  }

  return appendChecksum(checksum, deque.length)
}

benchmark(`both-ends traffic (N = ${STREAM.length.toLocaleString()})`, async ({ bench }) => {
  const expected = arrayBothEnds()

  await bench.compare(
    ...DEQUE_KINDS.map((kind) =>
      checkedBench(bench, kind, expected, () => {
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
            checksum = appendChecksum(checksum, index % 6 === 2 ? deque.popBack() : deque.popFront())
          }
        }

        return appendChecksum(checksum, deque.size)
      }),
    ),
    checkedBench(bench, 'denque', expected, () => {
      const deque = new Denque<number>()

      let checksum = 0

      for (let index = 0; index < STREAM.length; index += 1) {
        const value = STREAM[index]

        if (index % 2 === 0) {
          deque.unshift(value)
        } else {
          deque.push(value)
        }

        if (index % 3 === 2) {
          checksum = appendChecksum(checksum, index % 6 === 2 ? deque.pop()! : deque.shift()!)
        }
      }

      return appendChecksum(checksum, deque.length)
    }),
    bench('Array unshift/push/pop/shift', () => {
      sink[0] = arrayBothEnds()
    }),
    QUADRATIC_BASELINE_OPTIONS,
  )
})

const ITERATED = 100_000

benchmark(`full iteration (N = ${ITERATED.toLocaleString()})`, async ({ bench }) => {
  const items = integers(ITERATED)
  const array = [...items]
  const deques = DEQUE_KINDS.map((kind) => [kind, __DEQUE_LAYOUTS[kind]({ items })] as const)
  const expected = items.reduce(appendChecksum, 0)

  await bench.compare(
    ...deques.map(([kind, deque]) =>
      checkedBench(bench, kind, expected, () => {
        let checksum = 0

        for (const value of deque) {
          checksum = appendChecksum(checksum, value)
        }

        return checksum
      }),
    ),
    checkedBench(bench, 'Array', expected, () => {
      let checksum = 0

      for (const value of array) {
        checksum = appendChecksum(checksum, value)
      }

      return checksum
    }),
    BENCH_OPTIONS,
  )
})
