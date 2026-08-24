import { safeString } from '@knotkit/errors'
import { TspInvalidInputError, TspParseError } from '../errors'
import type { Point, TspInstance } from '../tsp-instance'
import type { Tour } from '../tour'

/** Report malformed TSPLIB input through the package parse class. */
export function parseFailure(message: string): never {
  throw new TspParseError('PARSE_ERROR', message)
}

/** Validate a direct instance name. */
export function assertInstanceName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new TspInvalidInputError('INVALID_INSTANCE', 'Instance name must be a non-empty string')
  }
}

/** Validate one finite two-dimensional point. */
export function assertPoint(point: unknown, index: number): asserts point is Point {
  if (typeof point !== 'object' || point === null) {
    throw new TspInvalidInputError('INVALID_INSTANCE', `Point ${index} must be an object with finite x and y values`)
  }

  const candidate: { readonly x?: unknown; readonly y?: unknown } = point

  if (typeof candidate.x !== 'number' || !Number.isFinite(candidate.x)) {
    throw new TspInvalidInputError('INVALID_INSTANCE', `Point ${index} x must be finite`)
  }

  if (typeof candidate.y !== 'number' || !Number.isFinite(candidate.y)) {
    throw new TspInvalidInputError('INVALID_INSTANCE', `Point ${index} y must be finite`)
  }
}

/** Validate an instance at every public algorithm boundary. */
export function assertTspInstance(instance: unknown): asserts instance is TspInstance {
  if (typeof instance !== 'object' || instance === null) {
    throw new TspInvalidInputError('INVALID_INSTANCE', 'Instance must be a tsp-euc-2d object')
  }

  const candidate: {
    readonly kind?: unknown
    readonly name?: unknown
    readonly points?: unknown
  } = instance

  if (candidate.kind !== 'tsp-euc-2d') {
    throw new TspInvalidInputError('INVALID_INSTANCE', 'Instance kind must be tsp-euc-2d')
  }

  assertInstanceName(candidate.name)

  if (!Array.isArray(candidate.points)) {
    throw new TspInvalidInputError('INVALID_INSTANCE', 'Instance points must be an array')
  }

  if (candidate.points.length < 3) {
    throw new TspInvalidInputError(
      'TOO_FEW_POINTS',
      `A TSP instance requires at least three points, found ${candidate.points.length}`,
    )
  }

  for (const [index, point] of candidate.points.entries()) {
    assertPoint(point, index)
  }
}

/** Validate a full dense permutation over an instance's city indices. */
export function assertTour(instance: TspInstance, tour: unknown): asserts tour is Tour {
  if (!Array.isArray(tour) || tour.length !== instance.points.length) {
    throw new TspInvalidInputError(
      'INVALID_TOUR',
      `Tour must be an array containing ${instance.points.length} cities exactly once`,
    )
  }

  const seen = new Uint8Array(instance.points.length)

  for (const [position, city] of tour.entries()) {
    if (!Number.isSafeInteger(city) || city < 0 || city >= instance.points.length) {
      throw new TspInvalidInputError(
        'INVALID_TOUR',
        `Tour position ${position} must contain an integer from 0 through ${instance.points.length - 1}, found ${safeString(city)}`,
      )
    }

    if (seen[city] !== 0) {
      throw new TspInvalidInputError('INVALID_TOUR', `Tour contains city ${city} more than once`)
    }

    seen[city] = 1
  }
}

/** Validate one probability controlled by the TSP orchestration layer. */
export function assertRate(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new TspInvalidInputError('INVALID_RATE', `${name} must be a finite number from 0 through 1`)
  }
}

/** Validate a positive even population count. */
export function assertPopulationSize(value: number): void {
  if (!Number.isSafeInteger(value) || value < 2 || value % 2 !== 0) {
    throw new TspInvalidInputError('INVALID_POPULATION_SIZE', 'populationSize must be a positive even safe integer')
  }
}

/** Validate a positive even offspring count large enough for survivor selection. */
export function assertOffspringSize(value: number, populationSize: number): void {
  if (!Number.isSafeInteger(value) || value < 2 || value % 2 !== 0 || value < populationSize) {
    throw new TspInvalidInputError(
      'INVALID_OFFSPRING_SIZE',
      'offspringSize must be a positive even safe integer at least as large as populationSize',
    )
  }
}

/** Validate a tournament count against the current population. */
export function assertTspTournamentSize(value: number, populationSize: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > populationSize) {
    throw new TspInvalidInputError(
      'INVALID_TOURNAMENT_SIZE',
      `tournamentSize must be a safe integer from 1 through ${populationSize}`,
    )
  }
}

/** Validate a non-negative generation or stagnation budget. */
export function assertGenerationBudget(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TspInvalidInputError('INVALID_GENERATION_BUDGET', `${name} must be a non-negative safe integer`)
  }
}

/** Validate an optional positive generation interval. */
export function assertLocalSearchInterval(value: number | undefined): void {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) {
    throw new TspInvalidInputError(
      'INVALID_LOCAL_SEARCH_INTERVAL',
      'localSearchInterval must be undefined or a positive safe integer',
    )
  }
}

/** Validate a non-negative local-search attempt count. */
export function assertLocalSearchAttempts(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TspInvalidInputError(
      'INVALID_LOCAL_SEARCH_ATTEMPTS',
      'localSearchAttempts must be a non-negative safe integer',
    )
  }
}
