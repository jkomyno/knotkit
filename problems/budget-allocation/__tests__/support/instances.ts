import { splitmix32, uniformInt } from '@knotkit/prng'
import { sampleIndices } from '@knotkit/sampling'
import {
  Budget,
  type BudgetAllocationInstance,
  type BudgetAllocationSpec,
  INSTANCE_GRAPH_PRESETS,
  budgetAllocationInstance,
} from '../../src/index'
import spec from '../../fixtures/instances.json'

/** Parameters of one simulated channel-to-customer instance. */
export interface InstanceParameters {
  readonly name: string
  readonly channelCount: number
  readonly customerCount: number
  readonly degree: { readonly min: number; readonly max: number }
  readonly bound: { readonly min: number; readonly max: number }
}

/**
 * Simulate an instance shaped like the upstream KONECT preprocessing: each channel reaches a uniformly drawn number of
 * distinct customers, each edge carries one of `steps` evenly spaced probabilities `i / denominator`, and each
 * channel's bound is drawn uniformly from the inclusive range. The upstream ratings map to probabilities from 0.1 to
 * 1, which activate every customer of a dense instance within a few units; the fixture scales them down so the
 * budgets stay below saturation.
 */
export function simulateInstance(
  parameters: InstanceParameters,
  probability: { readonly steps: number; readonly denominator: number },
  seed: number,
): BudgetAllocationSpec {
  const random = splitmix32(seed)
  const between = (range: { readonly min: number; readonly max: number }): number =>
    range.min + uniformInt(random, range.max - range.min + 1)
  const bounds = Array.from({ length: parameters.channelCount }, () => between(parameters.bound))
  const edges: [number, number, number][] = []
  for (let channel = 0; channel < parameters.channelCount; channel += 1) {
    for (const customer of sampleIndices(random, parameters.customerCount, between(parameters.degree))) {
      edges.push([channel, customer, (1 + uniformInt(random, probability.steps)) / probability.denominator])
    }
  }
  return { channelCount: parameters.channelCount, customerCount: parameters.customerCount, bounds, edges }
}

/** One simulated instance. `load()` builds it on demand in the requested graph layout. */
export interface Fixture {
  readonly name: string
  readonly spec: () => BudgetAllocationSpec
  readonly load: (layout?: keyof typeof INSTANCE_GRAPH_PRESETS) => BudgetAllocationInstance
}

export const budgets: readonly Budget[] = spec.budgets.map(Budget.make)

/**
 * The family the exact search is checked and timed on: small instances with upstream's unscaled probabilities, from
 * 0.1 to 1, so customers saturate and greedy can fall short of the optimum.
 */
export const exactBudgets: readonly Budget[] = spec.exact.budgets.map(Budget.make)

export function loadExactFixtures(): readonly Fixture[] {
  const { name, seed, count, instance, probability } = spec.exact
  return Array.from({ length: count }, (_, index) => {
    const description = (): BudgetAllocationSpec => simulateInstance({ name, ...instance }, probability, seed + index)
    return {
      name: `${name}-${index}`,
      spec: description,
      load: (layout = 'compressed-sparse-row') =>
        budgetAllocationInstance(description(), INSTANCE_GRAPH_PRESETS[layout]),
    }
  })
}

export function loadFixtures(): readonly Fixture[] {
  return spec.instances.map((parameters, index) => {
    const description = (): BudgetAllocationSpec => simulateInstance(parameters, spec.probability, spec.seed + index)
    return {
      name: parameters.name,
      spec: description,
      load: (layout = 'compressed-sparse-row') =>
        budgetAllocationInstance(description(), INSTANCE_GRAPH_PRESETS[layout]),
    }
  })
}
