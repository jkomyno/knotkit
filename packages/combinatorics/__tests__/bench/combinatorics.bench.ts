import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import {
  COMBINATORICS_MAX_COUNT,
  bellNumber,
  binomialCoefficient,
  combinationCursor,
  combinations,
  factorial,
  logBinomialCoefficient,
  logFactorial,
  nextCombination,
  nextPermutation,
  nextTuple,
  permutationCursor,
  stirlingFirstKindRow,
  stirlingSecondKindRow,
  tupleCursor,
} from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const count = COMBINATORICS_MAX_COUNT
const middle = Math.floor(count / 2)
const large = Number.MAX_SAFE_INTEGER
const logChoices = 1_000_000
const rowOptions = { iterations: 7, time: 0, warmupIterations: 2, warmupTime: 0 }
const countOptions = { iterations: 100, time: 0, warmupIterations: 10, warmupTime: 0 }
const logOptions = { iterations: 2_000, time: 0, warmupIterations: 100, warmupTime: 0 }
const sweepOptions = { iterations: 20, time: 0, warmupIterations: 3, warmupTime: 0 }
const sweepItems = 20
const sweepChosen = 10

benchmark(`stirlingFirstKindRow (n = ${count})`, async ({ bench }) => {
  await bench('stirlingFirstKindRow', () => {
    sink[0] = Number(stirlingFirstKindRow(count)[middle] & 0xffffn)
  }).run(rowOptions)
})

benchmark(`stirlingSecondKindRow (n = ${count})`, async ({ bench }) => {
  await bench('stirlingSecondKindRow', () => {
    sink[0] = Number(stirlingSecondKindRow(count)[middle] & 0xffffn)
  }).run(rowOptions)
})

benchmark(`bellNumber (n = ${count})`, async ({ bench }) => {
  await bench('bellNumber', () => {
    sink[0] = Number(bellNumber(count) & 0xffffn)
  }).run(rowOptions)
})

benchmark(`factorial (n = ${count})`, async ({ bench }) => {
  await bench('factorial', () => {
    sink[0] = Number(factorial(count) & 0xffffn)
  }).run(countOptions)
})

benchmark(`binomialCoefficient (n = ${count}, k = ${middle})`, async ({ bench }) => {
  await bench('binomialCoefficient', () => {
    sink[0] = Number(binomialCoefficient(count, middle) & 0xffffn)
  }).run(countOptions)
})

benchmark(`logFactorial (n = ${large})`, async ({ bench }) => {
  await bench('logFactorial', () => {
    sink[0] = logFactorial(large)
  }).run(logOptions)
})

benchmark(`logBinomialCoefficient (n = ${large}, k = ${logChoices})`, async ({ bench }) => {
  await bench('logBinomialCoefficient', () => {
    sink[0] = logBinomialCoefficient(large, logChoices)
  }).run(logOptions)
})

benchmark(`nextCombination (n = ${sweepItems}, k = ${sweepChosen}, every combination)`, async ({ bench }) => {
  const indices = Array.from({ length: sweepChosen }, (_, index) => index)

  await bench('nextCombination', () => {
    let steps = 0

    while (nextCombination(indices, sweepItems)) {
      steps += 1
    }

    sink[0] = steps + indices[sweepChosen - 1]
  }).run(sweepOptions)
})

benchmark(`combinations (n = ${sweepItems}, k = ${sweepChosen}, every combination)`, async ({ bench }) => {
  await bench('combinations', () => {
    let steps = 0

    for (const combination of combinations(sweepItems, sweepChosen)) {
      steps += combination[0]
    }

    sink[0] = steps
  }).run(sweepOptions)
})

const permutedItems = 9

benchmark(`nextPermutation (n = ${permutedItems}, every permutation)`, async ({ bench }) => {
  const values = Array.from({ length: permutedItems }, (_, index) => index)

  await bench('nextPermutation', () => {
    let steps = 0

    while (nextPermutation(values)) {
      steps += 1
    }

    sink[0] = steps + values[0]
  }).run(sweepOptions)
})

const tupleRadices = [4, 4, 4, 4, 4, 4, 4, 4, 4]

benchmark(`nextTuple (m = ${tupleRadices.length}, radix = ${tupleRadices[0]}, every tuple)`, async ({ bench }) => {
  const digits = tupleRadices.map(() => 0)

  await bench('nextTuple', () => {
    let steps = 0

    while (nextTuple(digits, tupleRadices)) {
      steps += 1
    }

    sink[0] = steps + digits[0]
  }).run(sweepOptions)
})

benchmark(`combinationCursor (n = ${sweepItems}, k = ${sweepChosen}, every combination)`, async ({ bench }) => {
  const cursor = combinationCursor(sweepItems, sweepChosen)

  await bench('combinationCursor', () => {
    let steps = 0

    while (cursor.step()) {
      steps += 1
    }

    sink[0] = steps + cursor.current[sweepChosen - 1]
  }).run(sweepOptions)
})

benchmark(`permutationCursor (n = ${permutedItems}, every permutation)`, async ({ bench }) => {
  const cursor = permutationCursor(Array.from({ length: permutedItems }, (_, index) => index))

  await bench('permutationCursor', () => {
    let steps = 0

    while (cursor.step()) {
      steps += 1
    }

    sink[0] = steps + cursor.current[0]
  }).run(sweepOptions)
})

benchmark(`tupleCursor (m = ${tupleRadices.length}, radix = ${tupleRadices[0]}, every tuple)`, async ({ bench }) => {
  const cursor = tupleCursor(tupleRadices)

  await bench('tupleCursor', () => {
    let steps = 0

    while (cursor.step()) {
      steps += 1
    }

    sink[0] = steps + cursor.current[0]
  }).run(sweepOptions)
})
