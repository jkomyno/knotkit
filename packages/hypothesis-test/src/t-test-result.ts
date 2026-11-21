import type { AlternativeHypothesisTestResult } from './hypothesis-test-result'

export interface TTestResult extends AlternativeHypothesisTestResult {
  /** Student's t statistic. Positive when the sample mean, or first mean, exceeds the reference. */
  readonly statistic: number
  /** Degrees of freedom of the null t distribution. Welch's test reports a fractional value. */
  readonly degreesOfFreedom: number
  readonly method: 'exact'
}
