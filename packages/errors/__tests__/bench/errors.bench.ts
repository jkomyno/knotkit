import { describe, test } from 'vitest'
import { InvalidInputError, ParseError, isInvalidInputError, isKnotkitError, safeString } from 'src'

/**
 * Local rather than `@knotkit/testing`'s sink on purpose: this package is the
 * substrate that test harness depends on, so taking a devDependency on it would
 * close a cycle between the two.
 */
const benchmarkSink: Float64Array = new Float64Array(1)

/**
 * A stand-in for the package-scoped subclasses every Knotkit package declares.
 * The bench measures the base classes' dispatch cost, so the subclass only has
 * to fix `packageName` and the code union, exactly as a real one does.
 */
class BenchInvalidInputError extends InvalidInputError<'BENCH_CODE'> {
  readonly packageName = '@knotkit/errors' as const

  constructor(message: string) {
    super('BENCH_CODE', message)
  }
}

class BenchParseError extends ParseError<'BENCH_CODE'> {
  readonly packageName = '@knotkit/errors' as const

  constructor(message: string) {
    super('BENCH_CODE', message)
  }
}

/**
 * Construction captures a stack trace, which costs three orders of magnitude
 * more than the guard and formatting paths, so each workload gets the batch
 * size that lands its body in milliseconds rather than seconds.
 */
const CONSTRUCTION_BATCH_SIZE = 1_000
const CLASSIFICATION_BATCH_SIZE = 20_000
const FORMAT_BATCH_SIZE = 20_000

/** Batches are timed per call, so iteration counts stay small and samples bounded. */
const benchOptions = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

/** The hostile value `safeString` exists for: `toString` throws. */
const hostileValue = {
  toString(): string {
    throw new Error('hostile toString')
  },
}

/** A plain value of each primitive shape, so the bench covers the common path too. */
const plainValue = { id: 7, label: 'seven' }

describe(`KnotkitError construction (throws = ${CONSTRUCTION_BATCH_SIZE.toLocaleString()})`, () => {
  test('base Error versus category subclasses', async ({ bench }) => {
    await bench.compare(
      bench('new Error', () => {
        let checksum = 0
        for (let index = 0; index < CONSTRUCTION_BATCH_SIZE; index += 1) {
          checksum += new Error(`failure ${index}`).message.length
        }
        benchmarkSink[0] = checksum
      }),
      bench('new BenchInvalidInputError', () => {
        let checksum = 0
        for (let index = 0; index < CONSTRUCTION_BATCH_SIZE; index += 1) {
          checksum += new BenchInvalidInputError(`failure ${index}`).message.length
        }
        benchmarkSink[0] = checksum
      }),
      bench('new BenchParseError', () => {
        let checksum = 0
        for (let index = 0; index < CONSTRUCTION_BATCH_SIZE; index += 1) {
          checksum += new BenchParseError(`failure ${index}`).message.length
        }
        benchmarkSink[0] = checksum
      }),
      benchOptions,
    )
  })
})

describe(`isInvalidInputError (classifications = ${CLASSIFICATION_BATCH_SIZE.toLocaleString()})`, () => {
  const invalidInput = new BenchInvalidInputError('bad argument')
  const parse = new BenchParseError('bad payload')
  const foreign = new Error('not a knotkit error')

  test('structural guard versus instanceof', async ({ bench }) => {
    await bench.compare(
      bench('isInvalidInputError', () => {
        let matches = 0
        for (let index = 0; index < CLASSIFICATION_BATCH_SIZE; index += 1) {
          if (isInvalidInputError(invalidInput)) {
            matches += 1
          }
          if (isInvalidInputError(parse)) {
            matches += 1
          }
          if (isInvalidInputError(foreign)) {
            matches += 1
          }
        }
        benchmarkSink[0] = matches
      }),
      bench('instanceof BenchInvalidInputError', () => {
        let matches = 0
        for (let index = 0; index < CLASSIFICATION_BATCH_SIZE; index += 1) {
          if (invalidInput instanceof BenchInvalidInputError) {
            matches += 1
          }
          if (parse instanceof BenchInvalidInputError) {
            matches += 1
          }
          if (foreign instanceof BenchInvalidInputError) {
            matches += 1
          }
        }
        benchmarkSink[0] = matches
      }),
      bench('isKnotkitError', () => {
        let matches = 0
        for (let index = 0; index < CLASSIFICATION_BATCH_SIZE; index += 1) {
          if (isKnotkitError(invalidInput)) {
            matches += 1
          }
          if (isKnotkitError(parse)) {
            matches += 1
          }
          if (isKnotkitError(foreign)) {
            matches += 1
          }
        }
        benchmarkSink[0] = matches
      }),
      benchOptions,
    )
  })
})

describe(`safeString (formats = ${FORMAT_BATCH_SIZE.toLocaleString()})`, () => {
  test('plain value versus hostile toString', async ({ bench }) => {
    await bench.compare(
      bench('String(plain)', () => {
        let checksum = 0
        for (let index = 0; index < FORMAT_BATCH_SIZE; index += 1) {
          checksum += String(plainValue).length
        }
        benchmarkSink[0] = checksum
      }),
      bench('safeString(plain)', () => {
        let checksum = 0
        for (let index = 0; index < FORMAT_BATCH_SIZE; index += 1) {
          checksum += safeString(plainValue).length
        }
        benchmarkSink[0] = checksum
      }),
      bench('safeString(hostile)', () => {
        let checksum = 0
        for (let index = 0; index < FORMAT_BATCH_SIZE; index += 1) {
          checksum += safeString(hostileValue).length
        }
        benchmarkSink[0] = checksum
      }),
      benchOptions,
    )
  })
})
