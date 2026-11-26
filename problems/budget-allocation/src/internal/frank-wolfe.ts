import type { IterationLimit, RelativeTolerance } from '../solver-options'
import type { Budget } from '../budget'
import type { BudgetAllocationInstance } from '../instance'

/** Integer lower and upper units per channel and the budget: the feasible region of one search node. */
export interface Box {
  readonly lower: Int32Array
  readonly upper: Int32Array
  readonly budget: Budget
}

export interface RelaxedSolution {
  /** At least the optimum over every fractional point of the box, so at least the integer optimum. */
  readonly upperBound: number
  /** The relaxed objective at `point`. */
  readonly value: number
  readonly point: Float64Array
  /** A supergradient at `point`, zero on channels the box fixes. */
  readonly gradient: Float64Array
  readonly iterations: number
  readonly evaluations: number
}

export interface FrankWolfeLimits {
  readonly iterations: IterationLimit
  readonly tolerance: RelativeTolerance
  /** Stop once the bound reaches this value; the caller only needs to know that it is no larger. */
  readonly stopAt: number
}

/**
 * Fill `out` with the vertex of the box that maximizes `gradient · v`: every channel at its lower bound, then the
 * remaining budget to the largest gradients, the lower channel first on a tie. The gradient is nonnegative, so the
 * vertex spends the whole budget the box allows, and it is integral because the bounds and the budget are.
 */
export function bestVertex(gradient: Float64Array, box: Box, out: Float64Array): void {
  const { lower, upper, budget } = box

  let remaining: number = budget
  const open: number[] = []

  for (let channel = 0; channel < lower.length; channel += 1) {
    out[channel] = lower[channel]
    remaining -= lower[channel]

    if (upper[channel] > lower[channel]) {
      open.push(channel)
    }
  }

  open.sort((a, b) => gradient[b] - gradient[a] || a - b)

  for (const channel of open) {
    if (remaining <= 0) {
      break
    }

    const take = Math.min(upper[channel] - lower[channel], remaining)

    out[channel] += take
    remaining -= take
  }
}

/**
 * Frank–Wolfe (conditional gradient) ascent on the concave relaxation of the objective over the box.
 *
 * With `a_st = −ln(1 − p_st)`, a customer's activation probability is `1 − exp(−Σ_s a_st x_s)`, which is concave in
 * `x` and equals the objective at every integer point. An edge with `p_st = 1` has no finite rate, so its units
 * enter linearly and the term is capped at one: `min(1, 1 − exp(−z_t) + w_t)`. That is still concave and still exact at
 * integer points. Each step moves toward {@link bestVertex} with an exact line search, and every step certifies
 * `F(x) + g · (v − x)`, plus a rounding allowance, as an upper bound, because a concave function lies below each of its
 * supergradient planes. This is the Frank–Wolfe duality gap (Jaggi, ICML 2013), and it holds whether or not the iteration
 * has converged. The capped terms are not smooth, so on instances with certain edges the ascent can stall and leave the
 * bound loose, never wrong.
 *
 * Each iteration makes one gradient pass per open channel, counted as one evaluation each, like a marginal gain.
 */
export function frankWolfe(
  instance: BudgetAllocationInstance,
  box: Box,
  start: Float64Array,
  limits: FrankWolfeLimits,
): RelaxedSolution {
  const { channelCount, customerCount, graph } = instance
  const { lower, upper } = box
  const point = Float64Array.from(start)
  const exponent = new Float64Array(customerCount)
  const certain = new Float64Array(customerCount)
  const exponentStep = new Float64Array(customerCount)
  const certainStep = new Float64Array(customerCount)
  const weight = new Float64Array(customerCount)
  const gradient = new Float64Array(channelCount)
  const vertex = new Float64Array(channelCount)

  let scale = 0
  let sum = 0
  const spread = (exponents: Float64Array, certains: Float64Array) => (customer: number, probability: number) => {
    const t = customer - channelCount

    if (probability === 1) {
      certains[t] += scale
    } else {
      exponents[t] -= scale * Math.log1p(-probability)
    }
  }
  const spreadPoint = spread(exponent, certain)
  const spreadStep = spread(exponentStep, certainStep)

  let terms = 0
  const accumulate = (customer: number, probability: number): void => {
    const t = customer - channelCount

    sum += probability === 1 ? (weight[t] > 0 ? 1 : 0) : -Math.log1p(-probability) * weight[t]
    terms += 1
  }

  for (let channel = 0; channel < channelCount; channel += 1) {
    if (point[channel] > 0) {
      scale = point[channel]
      graph.forEachNeighbor(channel, spreadPoint)
    }
  }

  let upperBound = Number.POSITIVE_INFINITY
  let value = 0
  let iterations = 0
  let evaluations = 0

  for (;;) {
    value = 0

    for (let t = 0; t < customerCount; t += 1) {
      const inner = certain[t] - Math.expm1(-exponent[t])

      if (inner < 1) {
        value += inner
        weight[t] = Math.exp(-exponent[t])
      } else {
        value += 1
        weight[t] = 0
      }
    }

    let gap = 0
    let magnitude = value
    terms = customerCount + channelCount

    for (let channel = 0; channel < channelCount; channel += 1) {
      if (upper[channel] > lower[channel]) {
        sum = 0
        graph.forEachNeighbor(channel, accumulate)
        gradient[channel] = sum
        evaluations += 1
      } else {
        gradient[channel] = 0
      }
    }

    bestVertex(gradient, box, vertex)

    for (let channel = 0; channel < channelCount; channel += 1) {
      const term = gradient[channel] * (vertex[channel] - point[channel])

      gap += term
      magnitude += Math.abs(term)
    }

    let steepest = 0

    for (let channel = 0; channel < channelCount; channel += 1) {
      steepest = Math.max(steepest, gradient[channel])
    }

    magnitude += 2 * box.budget * steepest
    upperBound = Math.min(upperBound, value + gap + roundingAllowance(terms, magnitude))
    iterations += 1

    if (
      upperBound <= limits.stopAt ||
      upperBound - value <= limits.tolerance * value ||
      iterations >= limits.iterations
    ) {
      break
    }

    exponentStep.fill(0)
    certainStep.fill(0)

    for (let channel = 0; channel < channelCount; channel += 1) {
      scale = vertex[channel] - point[channel]

      if (scale !== 0) {
        graph.forEachNeighbor(channel, spreadStep)
      }
    }

    const step = lineSearch(exponent, certain, exponentStep, certainStep)

    if (step === 0) {
      break
    }

    for (let channel = 0; channel < channelCount; channel += 1) {
      point[channel] += step * (vertex[channel] - point[channel])
    }

    for (let t = 0; t < customerCount; t += 1) {
      exponent[t] += step * exponentStep[t]
      certain[t] += step * certainStep[t]
    }
  }

  return { upperBound, value, point, gradient, iterations, evaluations }
}

/**
 * A first-order bound on the rounding error of a certificate summed from `terms` floating-point operations whose
 * absolute values add up to `magnitude`, with a few units of slack for `exp`, `expm1`, and `log1p`. `magnitude`
 * includes the largest gradient times twice the budget, which covers a gradient error against any feasible point, not
 * only the chosen vertex. Adding it keeps the bound above every feasible value even when the sums lose small terms.
 */
function roundingAllowance(terms: number, magnitude: number): number {
  return (terms + 8) * Number.EPSILON * magnitude
}

/**
 * The step in [0, 1] that maximizes the relaxed objective along the direction: safeguarded Newton on its right
 * derivative, which counts a capped term at exactly one when the step would lower it.
 */
function lineSearch(
  exponent: Float64Array,
  certain: Float64Array,
  exponentStep: Float64Array,
  certainStep: Float64Array,
): number {
  let curvature = 0
  const slope = (step: number): number => {
    let total = 0
    curvature = 0

    for (let t = 0; t < exponent.length; t += 1) {
      const dz = exponentStep[t]
      const dw = certainStep[t]

      if (dz !== 0 || dw !== 0) {
        const z = exponent[t] + step * dz
        const inner = certain[t] + step * dw - Math.expm1(-z)
        const decay = Math.exp(-z)
        const rate = dz * decay + dw

        if (inner < 1 || (inner === 1 && rate < 0)) {
          total += rate
          curvature -= dz * dz * decay
        }
      }
    }

    return total
  }

  if (slope(1) >= 0) {
    return 1
  }

  let low = 0
  let high = 1
  let step = 0
  let current = slope(0)

  if (current <= 0) {
    return 0
  }

  for (let round = 0; round < 60 && high - low > 1e-12; round += 1) {
    if (current > 0) {
      low = step
    } else {
      high = step
    }

    const newton = curvature < 0 ? step - current / curvature : Number.NaN

    step = newton > low && newton < high ? newton : (low + high) / 2
    current = slope(step)

    if (Math.abs(current) <= 1e-14) {
      break
    }
  }

  return step
}
