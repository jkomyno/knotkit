import { benchmarkSink } from '@knotkit/testing'
import { test } from 'vitest'
import { DEQUE_KINDS, DEQUE_LAYOUTS } from 'src'

/**
 * Scratch slot that every timed body writes its checksum into, so the
 * optimiser cannot drop work whose result is otherwise unobserved.
 */
const sink = benchmarkSink()

/**
 * A sample costs well under a millisecond to a few milliseconds, so a few
 * dozen samples keep the suite short while one garbage collection pause still
 * does not move the mean much.
 */
const BENCH_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

/**
 * Rows whose `Array` baseline is quadratic take most of a second per sample
 * at 100,000 elements, so they take fewer samples; the gap they measure is two
 * orders of magnitude, far wider than the noise ten samples leave.
 */
const QUADRATIC_BASELINE_OPTIONS = { ...BENCH_OPTIONS, iterations: 10, warmupIterations: 1 } as const

/** Deterministic integers below 2^20 from a fixed linear congruential sequence, built once. */
function integers(length: number): Float64Array {
  const values = new Float64Array(length)
  let state = 0x5eed
  for (let index = 0; index < length; index += 1) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    values[index] = state >>> 12
  }
  return values
}

/**
 * Baseline floor for a forward-only queue whose largest size is known: a
 * pre-sized `Int32Array` with head and tail cursors, as
 * `problems/mst/src/internal/root-parents.ts` uses for its breadth-first walk.
 * It never wraps, grows, or pops at the back, which is exactly what a deque
 * pays for, so no deque layout should beat it.
 */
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

  // Every element in at the back, then out at the front: a queue drained in
  // arrival order, the shape of a breadth-first walk or a work list.
  test(`first-in first-out stream (N = ${length.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      ...DEQUE_KINDS.map((kind) =>
        bench(kind, () => {
          const deque = DEQUE_LAYOUTS[kind]()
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
      // The queue every agent writes first. `shift` moves every remaining
      // element unless the engine can trim the array in place.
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

// A running sum over the last WINDOW values of a stream: every push past the
// first WINDOW evicts one value, which the sum subtracts.
test(`sliding-window sum (window = ${WINDOW.toLocaleString()}, N = ${STREAM.length.toLocaleString()})`, async ({
  bench,
}) => {
  await bench.compare(
    ...DEQUE_KINDS.map((kind) =>
      bench(kind, () => {
        const window = DEQUE_LAYOUTS[kind]({ capacity: WINDOW })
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
    // The same window kept in an Array, evicting with `shift`.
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

// Pushes and pops at both ends in a fixed pattern: pushes alternate between
// the front and the back, and every third push is followed by one pop,
// alternating ends. Three pushes per pop leaves about two thirds of the
// stream resident at the end, so the deque grows throughout.
test(`both-ends traffic (N = ${STREAM.length.toLocaleString()})`, async ({ bench }) => {
  await bench.compare(
    ...DEQUE_KINDS.map((kind) =>
      bench(kind, () => {
        const deque = DEQUE_LAYOUTS[kind]()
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
    // `unshift` and `shift` both move every element of an Array.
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

// A full `for…of` walk; the deques are built once, outside the timed bodies.
test(`full iteration (N = ${ITERATED.toLocaleString()})`, async ({ bench }) => {
  const items = integers(ITERATED)
  const array = [...items]
  const deques = DEQUE_KINDS.map((kind) => [kind, DEQUE_LAYOUTS[kind]({ items })] as const)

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
