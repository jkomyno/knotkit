import { InvalidInputError, ParseError } from '@knotkit/errors'

/** The closed list of machine-readable failures emitted by `@knotkit/problem-tsp`. */
export const TSP_ERROR_CODES = [
  'PARSE_ERROR',
  'INVALID_INSTANCE',
  'TOO_FEW_POINTS',
  'INVALID_TOUR',
  'INVALID_POPULATION_SIZE',
  'INVALID_OFFSPRING_SIZE',
  'INVALID_TOURNAMENT_SIZE',
  'INVALID_RATE',
  'INVALID_GENERATION_BUDGET',
  'INVALID_LOCAL_SEARCH_INTERVAL',
  'INVALID_LOCAL_SEARCH_ATTEMPTS',
  'INVALID_RANDOM_SOURCE',
  'INVALID_POLICY',
  'EVOLUTION_COMPLETE',
] as const

/** A machine-readable failure emitted by `@knotkit/problem-tsp`. */
export type TspErrorCode = (typeof TSP_ERROR_CODES)[number]

/** Thrown when TSPLIB text cannot be decoded as a supported Euclidean instance. */
export class TspParseError extends ParseError<TspErrorCode> {
  readonly packageName = '@knotkit/problem-tsp' as const
}

/** Thrown when a direct instance, tour, policy option, or solver operation violates its contract. */
export class TspInvalidInputError extends InvalidInputError<TspErrorCode> {
  readonly packageName = '@knotkit/problem-tsp' as const
}
