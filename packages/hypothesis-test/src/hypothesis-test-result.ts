import type { Probability } from '@knotkit/distribution'

/** Direction of the alternative hypothesis. */
export type HypothesisTestAlternative = 'two-sided' | 'less' | 'greater'

/** Whether the p-value uses a finite-sample null law or its large-sample approximation. */
export type HypothesisTestMethod = 'exact' | 'asymptotic'

export interface HypothesisTestResult {
  /** The statistic defined by the test. */
  readonly statistic: number
  /** Null probability of a result at least as extreme as the observed one. */
  readonly pValue: Probability
  /** The method used to calculate the p-value. */
  readonly method: HypothesisTestMethod
}

export interface AlternativeHypothesisTestResult extends HypothesisTestResult {
  /** The alternative hypothesis used to order outcomes. */
  readonly alternative: HypothesisTestAlternative
}
