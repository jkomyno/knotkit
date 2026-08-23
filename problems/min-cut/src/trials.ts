import { MinCutInvalidInputError } from './errors'

const EULER_MASCHERONI = 0.577_215_664_901_532_9
const DIRECT_HARMONIC_LIMIT = 100_000

function assertEstimatorInputs(vertexCount: number, targetFailureProbability: number): void {
  if (!Number.isSafeInteger(vertexCount) || vertexCount < 0 || vertexCount > 0x7fff_ffff) {
    throw new MinCutInvalidInputError('INVALID_GRAPH', 'vertexCount must be an integer between 0 and 2^31 - 1')
  }

  if (vertexCount < 2) {
    throw new MinCutInvalidInputError(
      'TOO_FEW_VERTICES',
      `Minimum cut requires at least two vertices, found ${vertexCount}`,
    )
  }

  if (!Number.isFinite(targetFailureProbability) || targetFailureProbability <= 0 || targetFailureProbability >= 1) {
    throw new MinCutInvalidInputError(
      'INVALID_FAILURE_PROBABILITY',
      'targetFailureProbability must be a finite number strictly between 0 and 1',
    )
  }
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

/** Estimate classic Karger trials from its `2 / (n(n - 1))` success lower bound. */
export function estimateKargerTrials(vertexCount: number, targetFailureProbability: number): number {
  assertEstimatorInputs(vertexCount, targetFailureProbability)
  const successProbability = 2 / (vertexCount * (vertexCount - 1))
  return trialsForSuccessProbability(successProbability, targetFailureProbability)
}

/** Estimate Karger-Stein trials from the published `1 / (2 H_n - 2)` success lower bound. */
export function estimateKargerSteinTrials(vertexCount: number, targetFailureProbability: number): number {
  assertEstimatorInputs(vertexCount, targetFailureProbability)
  const successProbability = 1 / (2 * harmonicNumber(vertexCount) - 2)
  return trialsForSuccessProbability(successProbability, targetFailureProbability)
}
