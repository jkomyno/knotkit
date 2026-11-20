import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import {
  COMBINATORICS_MAX_COUNT,
  bellNumber,
  binomialCoefficient,
  factorial,
  logBinomialCoefficient,
  logFactorial,
  stirlingFirstKindRow,
  stirlingSecondKindRow,
} from '../../src'

const sink = benchmarkSink()
const count = COMBINATORICS_MAX_COUNT
const middle = Math.floor(count / 2)
const large = Number.MAX_SAFE_INTEGER
const logChoices = 1_000_000
const rowOptions = { iterations: 7, time: 0, warmupIterations: 2, warmupTime: 0 }
const countOptions = { iterations: 100, time: 0, warmupIterations: 10, warmupTime: 0 }
const logOptions = { iterations: 2_000, time: 0, warmupIterations: 100, warmupTime: 0 }

test(`stirlingFirstKindRow (n = ${count})`, async ({ bench }) => {
  await bench('stirlingFirstKindRow', () => {
    sink[0] = Number(stirlingFirstKindRow(count)[middle] & 0xffffn)
  }).run(rowOptions)
})

test(`stirlingSecondKindRow (n = ${count})`, async ({ bench }) => {
  await bench('stirlingSecondKindRow', () => {
    sink[0] = Number(stirlingSecondKindRow(count)[middle] & 0xffffn)
  }).run(rowOptions)
})

test(`bellNumber (n = ${count})`, async ({ bench }) => {
  await bench('bellNumber', () => {
    sink[0] = Number(bellNumber(count) & 0xffffn)
  }).run(rowOptions)
})

test(`factorial (n = ${count})`, async ({ bench }) => {
  await bench('factorial', () => {
    sink[0] = Number(factorial(count) & 0xffffn)
  }).run(countOptions)
})

test(`binomialCoefficient (n = ${count}, k = ${middle})`, async ({ bench }) => {
  await bench('binomialCoefficient', () => {
    sink[0] = Number(binomialCoefficient(count, middle) & 0xffffn)
  }).run(countOptions)
})

test(`logFactorial (n = ${large})`, async ({ bench }) => {
  await bench('logFactorial', () => {
    sink[0] = logFactorial(large)
  }).run(logOptions)
})

test(`logBinomialCoefficient (n = ${large}, k = ${logChoices})`, async ({ bench }) => {
  await bench('logBinomialCoefficient', () => {
    sink[0] = logBinomialCoefficient(large, logChoices)
  }).run(logOptions)
})
