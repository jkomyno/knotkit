import { COMBINATORICS_MAX_COUNT, factorial, logFactorial } from 'src'
import fixtures from '../fixtures/reference-values.json'
import { assertRelative } from '../support/accuracy'

describe('factorial', () => {
  it.each(fixtures.rows)('matches the exact reference at $n', ({ n, factorial: expected }) => {
    expect(factorial(n)).toBe(BigInt(expected))
  })
})

describe('logFactorial', () => {
  it.each(fixtures.rows)('matches the small reference at $n', ({ n, logFactorial: expected }) => {
    assertRelative(logFactorial(n), Number(expected))
  })

  it.each(fixtures.factorialLogs)('matches the high-precision reference at $n', ({ n, log }) => {
    assertRelative(logFactorial(n), Number(log), n <= COMBINATORICS_MAX_COUNT ? 1e-15 : 1e-14)
  })
})
