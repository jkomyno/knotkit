import { MinCutInvalidInputError } from './errors'
import { assertFailureProbability, assertSolvableVertexCount } from './internal/validation'

const EULER_MASCHERONI = 0.577_215_664_901_532_9
const DIRECT_HARMONIC_LIMIT = 100_000

function assertEstimatorInputs(vertexCount: number, targetFailureProbability: number): void {
  assertSolvableVertexCount(vertexCount)
  assertFailureProbability(targetFailureProbability)
}

function harmonicNumber(n: number): number {
  if (n <= DIRECT_HARMONIC_LIMIT) {
    let sum = 0

    for (let denominator = 1; denominator <= n; denominator += 1) {
      sum += 1 / denominator
    }

    return sum
  }

  // Euler-Maclaurin's next omitted term is below floating-point resolution at
  // this threshold. This avoids an input-sized loop for a count-only helper.
  const inverse = 1 / n
  const inverseSquared = inverse * inverse
  return Math.log(n) + EULER_MASCHERONI + inverse / 2 - inverseSquared / 12 + (inverseSquared * inverseSquared) / 120
}

function trialsForSuccessProbability(successProbability: number, targetFailureProbability: number): number {
  if (successProbability === 1) {
    return 1
  }

  const trials = Math.ceil(Math.log(targetFailureProbability) / Math.log1p(-successProbability))

  if (!Number.isSafeInteger(trials)) {
    throw new MinCutInvalidInputError(
      'INVALID_TRIAL_COUNT',
      'The requested failure probability requires more than Number.MAX_SAFE_INTEGER trials',
    )
  }

  return Math.max(1, trials)
}

/**
 * Estimate how many independent classic Karger trials bring the chance of
 * missing the minimum cut down to `targetFailureProbability`, from the
 * single-trial success lower bound `2 / (n(n - 1))`.
 *
 * The bound is a worst case, so the returned budget is conservative: on most
 * graphs far fewer trials suffice. Runs in `O(1)`.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH` or
 * `TOO_FEW_VERTICES` for an unusable vertex count,
 * `INVALID_FAILURE_PROBABILITY` when the target is not strictly between 0
 * and 1, or `INVALID_TRIAL_COUNT` when the budget overflows the safe integer
 * range.
 */
export function estimateKargerTrials(vertexCount: number, targetFailureProbability: number): number {
  assertEstimatorInputs(vertexCount, targetFailureProbability)
  const successProbability = 2 / (vertexCount * (vertexCount - 1))
  return trialsForSuccessProbability(successProbability, targetFailureProbability)
}

/**
 * Estimate how many independent Karger-Stein runs bring the chance of
 * missing the minimum cut down to `targetFailureProbability`, from the
 * single-run success lower bound `1 / (2 H_n - 2)`.
 *
 * Runs in `O(min(n, 100 000))`: the harmonic number is summed directly up to
 * that size and approximated by its Euler-Maclaurin expansion above it.
 *
 * @throws {MinCutInvalidInputError} With the same codes as
 * {@link estimateKargerTrials}.
 */
export function estimateKargerSteinTrials(vertexCount: number, targetFailureProbability: number): number {
  assertEstimatorInputs(vertexCount, targetFailureProbability)
  const successProbability = 1 / (2 * harmonicNumber(vertexCount) - 2)
  return trialsForSuccessProbability(successProbability, targetFailureProbability)
}
