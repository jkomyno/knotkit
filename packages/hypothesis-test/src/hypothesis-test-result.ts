import type { Probability } from 'knotkit/distribution'

export const HYPOTHESIS_TEST_ALTERNATIVES: readonly ['two-sided', 'less', 'greater'] = Object.freeze([
  'two-sided',
  'less',
  'greater',
] as const)

/** Direction of the alternative hypothesis. */
export type HypothesisTestAlternative = (typeof HYPOTHESIS_TEST_ALTERNATIVES)[number]

/** Whether the p-value uses a finite-sample null distribution or its large-sample approximation. */
export type HypothesisTestMethod = 'exact' | 'asymptotic'

export interface HypothesisTestAlternativeOptions {
  /** Defaults to `two-sided`. */
  readonly alternative?: HypothesisTestAlternative
}

export interface HypothesisTestResult {
  readonly statistic: number
  /** Null probability of a result at least as extreme as the observed one. */
  readonly pValue: Probability
  readonly method: HypothesisTestMethod
}

export interface AlternativeHypothesisTestResult extends HypothesisTestResult {
  /** The alternative hypothesis used to order outcomes. */
  readonly alternative: HypothesisTestAlternative
}

/** The p-value method a rank test may be asked for. `auto` picks `exact` or `asymptotic` from the input. */
export type HypothesisTestMethodOption = 'auto' | HypothesisTestMethod
