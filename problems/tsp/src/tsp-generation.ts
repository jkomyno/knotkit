import type { EvolutionSnapshot } from '@knotkit/evolution'
import type { Tour } from './tour'

/** One immutable tour paired with the cost computed for that exact array. */
export interface EvaluatedTour {
  readonly tour: Tour
  readonly cost: number
}

/** Operator work performed while producing one generation. */
export interface TspOperatorCounts {
  readonly crossovers: number
  readonly mutations: number
  readonly localSearchImprovements: number
}

/** Serializable public summary of one deterministic TSP generation. */
export interface TspGeneration extends TspOperatorCounts {
  readonly kind: 'tsp-generation'
  readonly generation: number
  readonly bestTour: Tour
  readonly bestCost: number
  readonly generationBestCost: number
  readonly meanCost: number
  readonly worstCost: number
  readonly generationsWithoutImprovement: number
}

/** Convert the generic engine state into the problem's public generation record. */
export function tspGeneration(snapshot: EvolutionSnapshot<EvaluatedTour>, counts: TspOperatorCounts): TspGeneration {
  return Object.freeze({
    kind: 'tsp-generation',
    generation: snapshot.generation,
    bestTour: snapshot.best.value.tour,
    bestCost: snapshot.best.score,
    generationBestCost: snapshot.generationBest.score,
    meanCost: snapshot.meanScore,
    worstCost: snapshot.worstScore,
    generationsWithoutImprovement: snapshot.generationsWithoutImprovement,
    crossovers: counts.crossovers,
    mutations: counts.mutations,
    localSearchImprovements: counts.localSearchImprovements,
  })
}
