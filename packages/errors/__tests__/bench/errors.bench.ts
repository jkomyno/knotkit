import { benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { InvalidInputError, ParseError, isInvalidInputError, isKnotkitError, safeString } from '../../src'

const benchmark = benchmarkTest(test)

const benchmarkSink: Float64Array = new Float64Array(1)

class BenchInvalidInputError extends InvalidInputError<'BENCH_CODE'> {
  readonly moduleName = 'knotkit/errors' as const

  constructor(message: string) {
    super('BENCH_CODE', message)
  }
}

class BenchParseError extends ParseError<'BENCH_CODE'> {
  readonly moduleName = 'knotkit/errors' as const

  constructor(message: string) {
    super('BENCH_CODE', message)
  }
}

const CONSTRUCTION_BATCH_SIZE = 1_000
const CLASSIFICATION_BATCH_SIZE = 20_000
const FORMAT_BATCH_SIZE = 20_000

const benchOptions = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const hostileValue = {
  toString(): string {
    throw new Error('hostile toString')
  },
}

const plainValue = { id: 7, label: 'seven' }

describe(`KnotkitError construction (throws = ${CONSTRUCTION_BATCH_SIZE.toLocaleString()})`, () => {
  benchmark('base Error versus category subclasses', async ({ bench }) => {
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

  benchmark('structural guard versus instanceof', async ({ bench }) => {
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
  benchmark('plain value versus hostile toString', async ({ bench }) => {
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
