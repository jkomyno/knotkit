import { describe, expect, it } from 'bun:test'
import { uniformDistribution } from 'knotkit/distribution'
import { splitmix32, xoroshiro128StarStar } from 'knotkit/prng'
import { Probability, chiSquaredGoodnessOfFitTest, kolmogorovSmirnovTest } from '../../src'
import { ACCEPT_P_VALUE, REJECT_P_VALUE } from '../support/p-value-thresholds'

const BYTE_VALUES = 256
const NIBBLE_VALUES = 16
const COUNT_DRAWS = BYTE_VALUES * 16
const FLOAT_DRAWS = 10_000

// Each count cell has expectation 16. A constant byte gives Pearson's statistic 255 × COUNT_DRAWS.
// Repeated nibbles confine pairs to the diagonal and give at least 15 × COUNT_DRAWS. Both values put
// the upper chi-squared tail below REJECT_P_VALUE regardless of the sampled words.
const equalProbabilities = Array<Probability>(BYTE_VALUES).fill(Probability.make(1 / BYTE_VALUES))
const uniform = uniformDistribution({ lowerBound: 0, upperBound: 1 })

interface Observation {
  readonly topByte: number
  readonly lowByte: number
  readonly fraction: number
}

type Start = () => () => Observation

const splitmixSeed = 20261119
const xoroshiroSeed = [0x0123456789abcdefn, 0xfedcba9876543210n] as const

const generators: ReadonlyArray<{ name: string; seed: string; start: Start }> = [
  {
    name: 'splitmix32',
    seed: String(splitmixSeed),
    start: () => {
      const random = splitmix32(splitmixSeed)

      return () => {
        const fraction = random()
        const word = fraction * 2 ** 32

        return { topByte: word >>> 24, lowByte: word & 0xff, fraction }
      }
    },
  },
  {
    name: 'xoroshiro128StarStar',
    seed: xoroshiroSeed.map((word) => `0x${word.toString(16)}`).join(', '),
    start: () => {
      const generator = xoroshiro128StarStar(xoroshiroSeed)

      return () => {
        const word = generator.next()

        return {
          topByte: Number(word >> 56n),
          lowByte: Number(word & 0xffn),
          fraction: Number(word >> 11n) / 2 ** 53,
        }
      }
    },
  },
]

function countBytes(start: Start, brokenByte?: 'top' | 'low') {
  const draw = start()
  const top = new Uint32Array(BYTE_VALUES)
  const low = new Uint32Array(BYTE_VALUES)

  for (let i = 0; i < COUNT_DRAWS; i += 1) {
    const { topByte, lowByte } = draw()

    top[brokenByte === 'top' ? 0 : topByte] += 1
    low[brokenByte === 'low' ? 0 : lowByte] += 1
  }

  return { top, low }
}

function diagnostic(seed: string, { statistic, pValue }: { statistic: number; pValue: number }): string {
  return `seed=${seed}, statistic=${statistic}, pValue=${pValue}`
}

describe.each(generators)('$name', ({ seed, start }) => {
  it('fills the top and low bytes uniformly', () => {
    const bytes = countBytes(start)
    const brokenTop = countBytes(start, 'top')
    const brokenLow = countBytes(start, 'low')
    const top = chiSquaredGoodnessOfFitTest(bytes.top, equalProbabilities)
    const low = chiSquaredGoodnessOfFitTest(bytes.low, equalProbabilities)
    const topControl = chiSquaredGoodnessOfFitTest(brokenTop.top, equalProbabilities)
    const lowControl = chiSquaredGoodnessOfFitTest(brokenLow.low, equalProbabilities)

    expect(top.pValue, `top byte, ${diagnostic(seed, top)}`).toBeGreaterThan(ACCEPT_P_VALUE)
    expect(low.pValue, `low byte, ${diagnostic(seed, low)}`).toBeGreaterThan(ACCEPT_P_VALUE)
    expect(topControl.pValue, `constant top byte, ${diagnostic(seed, topControl)}`).toBeLessThan(REJECT_P_VALUE)
    expect(lowControl.pValue, `constant low byte, ${diagnostic(seed, lowControl)}`).toBeLessThan(REJECT_P_VALUE)
    expect(brokenLow.top, `top byte with constant low byte, seed=${seed}`).toEqual(bytes.top)
  })

  it('fills the 16 × 16 serial-pair cells uniformly', () => {
    const draw = start()
    const pairs = new Uint32Array(NIBBLE_VALUES ** 2)
    const repeated = new Uint32Array(pairs.length)

    for (let i = 0; i < COUNT_DRAWS; i += 1) {
      const first = draw().topByte >>> 4
      const second = draw().topByte >>> 4

      pairs[first * NIBBLE_VALUES + second] += 1
      repeated[first * NIBBLE_VALUES + first] += 1
    }

    const fit = chiSquaredGoodnessOfFitTest(pairs, equalProbabilities)
    const control = chiSquaredGoodnessOfFitTest(repeated, equalProbabilities)

    expect(fit.pValue, `serial pairs, ${diagnostic(seed, fit)}`).toBeGreaterThan(ACCEPT_P_VALUE)
    expect(control.pValue, `repeated serial pairs, ${diagnostic(seed, control)}`).toBeLessThan(REJECT_P_VALUE)
  })

  it('fills the unit interval with uniform floats', () => {
    const draw = start()
    const sample = Array.from({ length: FLOAT_DRAWS }, () => draw().fraction)
    const fit = kolmogorovSmirnovTest(sample, uniform)
    // Truncation to [0, 0.75) guarantees D ≥ 0.25 and an asymptotic upper tail below REJECT_P_VALUE.
    const control = kolmogorovSmirnovTest(
      sample.map((value) => value * 0.75),
      uniform,
    )

    expect(fit.pValue, `unit floats, ${diagnostic(seed, fit)}`).toBeGreaterThan(ACCEPT_P_VALUE)
    expect(control.pValue, `truncated unit floats, ${diagnostic(seed, control)}`).toBeLessThan(REJECT_P_VALUE)
  })
})
