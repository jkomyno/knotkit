import { InvalidInputError } from '@knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `@knotkit/evolution`. */
export const EVOLUTION_INVALID_INPUT_ERROR_CODES = [
  'EMPTY_POPULATION',
  'INVALID_GENERATION_COUNT',
  'INVALID_SCORE',
  'INVALID_SELECTION_SIZE',
  'INVALID_TOURNAMENT_SIZE',
  'INVALID_OBJECTIVE',
  'INVALID_PERMUTATION',
  'INVALID_INDEX',
  'INVALID_CUT',
  'DUPLICATE_ELEMENT',
  'UNEQUAL_PARENT_DOMAIN',
] as const

/** Every machine-readable error code emitted by `@knotkit/evolution`. */
export const EVOLUTION_ERROR_CODES: typeof EVOLUTION_INVALID_INPUT_ERROR_CODES = EVOLUTION_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `@knotkit/evolution`. */
export type EvolutionInvalidInputErrorCode = (typeof EVOLUTION_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/evolution`. */
export type EvolutionErrorCode = EvolutionInvalidInputErrorCode

/** Thrown when an evolution, selection, or permutation input violates its public contract. */
export class EvolutionInvalidInputError extends InvalidInputError<EvolutionInvalidInputErrorCode> {
  readonly packageName = '@knotkit/evolution' as const
}
