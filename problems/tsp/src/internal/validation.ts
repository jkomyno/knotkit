import { safeString } from '@knotkit/errors'
import { TspInvalidInputError, TspParseError } from '../errors'
import type { LocalSearchResult } from '../injection'
import type { Point, TspInstance } from '../tsp-instance'
import type { Tour } from '../tour'

/**
 * The largest `DIMENSION` a TSPLIB document may declare.
 *
 * The parser allocates one slot per declared city before reading any coordinate row, and
 * `farthestInsertion` is O(n^2), so an unbounded header would exhaust memory or reach the array
 * length ceiling and raise a bare `RangeError` instead of a package error.
 */
export const MAX_DIMENSION = 1_000_000

/** The fewest points that describe a closed Euclidean tour. */
export const MINIMUM_POINTS = 3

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

/** Validate that an instance's points are an array of at least the minimum supported size. */
export function assertPointsShape(points: unknown): asserts points is readonly unknown[] {
  if (!Array.isArray(points)) {
    throw new TspInvalidInputError('INVALID_INSTANCE', 'Instance points must be an array')
  }

  if (points.length < MINIMUM_POINTS) {
    throw new TspInvalidInputError(
      'TOO_FEW_POINTS',
      `A TSP instance requires at least ${MINIMUM_POINTS} points, found ${points.length}`,
    )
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

  assertPointsShape(candidate.points)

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

/**
 * The largest population survivor selection can serve.
 *
 * Survivors are drawn without replacement from `Math.exp(-rank)` weights, and `Math.exp(-746)` is exactly zero, so
 * a candidate ranked 746 or worse carries no weight and is ineligible. Competition ranking keeps the first 746
 * ordered positions at rank 745 or better, so a population of at most 746 always has enough eligible survivors.
 */
export const MAX_POPULATION_SIZE = 746

/** Validate a positive even population count survivor selection can fill. */
export function assertPopulationSize(value: number): void {
  if (!Number.isSafeInteger(value) || value < 2 || value % 2 !== 0 || value > MAX_POPULATION_SIZE) {
    throw new TspInvalidInputError(
      'INVALID_POPULATION_SIZE',
      `populationSize must be an even safe integer from 2 through ${MAX_POPULATION_SIZE}`,
    )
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

/** Validate the injected source before any option-dependent setup consumes it. */
export function assertRandomSource(value: unknown): asserts value is () => number {
  if (typeof value !== 'function') {
    throw new TspInvalidInputError('INVALID_RANDOM_SOURCE', 'random must be a function returning values in [0, 1)')
  }
}

/** Consume and validate one raw probability draw. */
export function drawUnitInterval(random: () => number): number {
  const value = random()

  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new TspInvalidInputError('INVALID_RANDOM_SOURCE', 'random must return a finite number in [0, 1)')
  }

  return value
}

/** Validate an injected policy callback before population construction begins. */
export function assertPolicy(value: unknown, name: string): asserts value is (...arguments_: never[]) => unknown {
  if (typeof value !== 'function') {
    throw new TspInvalidInputError('INVALID_POLICY', `${name} must be a function`)
  }
}

/** Validate parent indices returned by an injected parent-selection policy. */
export function assertParentIndices(indices: readonly number[], expectedSize: number, populationSize: number): void {
  if (!Array.isArray(indices) || indices.length !== expectedSize) {
    throw new TspInvalidInputError(
      'INVALID_POLICY',
      `Parent selection must return exactly ${expectedSize} source indices`,
    )
  }

  for (const [position, index] of indices.entries()) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= populationSize) {
      throw new TspInvalidInputError(
        'INVALID_POLICY',
        `Parent selection result ${position} must index a population of size ${populationSize}`,
      )
    }
  }
}

/** Validate the metadata returned by an injected local-search policy. */
export function assertLocalSearchImprovements(value: number, attempts: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > attempts) {
    throw new TspInvalidInputError(
      'INVALID_POLICY',
      `Local search improvements must be a safe integer from 0 through ${attempts}`,
    )
  }
}

/** Validate the record returned by an injected local-search policy before reading its tour. */
export function assertLocalSearchResult(value: unknown, attempts: number): asserts value is LocalSearchResult {
  if (typeof value !== 'object' || value === null || !('tour' in value) || !('improvements' in value)) {
    throw new TspInvalidInputError('INVALID_POLICY', 'Local search must return a tour and improvement count')
  }

  if (typeof value.improvements !== 'number') {
    throw new TspInvalidInputError('INVALID_POLICY', 'Local search improvements must be a number')
  }

  assertLocalSearchImprovements(value.improvements, attempts)
}
