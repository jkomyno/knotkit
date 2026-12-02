import { DistanceInvalidInputError } from './errors'

declare const maxDistanceBrand: unique symbol
type EditLimit = number & { readonly [maxDistanceBrand]: true }

const MaxDistance = {
  make: (value: number): EditLimit => {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new DistanceInvalidInputError('INVALID_MAX_DISTANCE', 'maxDistance must be a nonnegative safe integer')
    }

    return value as EditLimit
  },
}

/**
 * Minimum unit-cost insertions, deletions, and substitutions between Unicode code-point sequences.
 * Takes O(mn) time for nonempty inputs and O(m + n) additional space.
 */
export function levenshtein(first: string, second: string): number {
  return levenshteinWithin(first, second)
}

/**
 * Exact Levenshtein distance when it is at most maxDistance, or undefined otherwise.
 * The dynamic program visits only prefix pairs whose lengths differ by at most maxDistance.
 * @throws {DistanceInvalidInputError} INVALID_MAX_DISTANCE when maxDistance is not a nonnegative safe integer.
 */
export function boundedLevenshtein(first: string, second: string, maxDistance: number): number | undefined {
  const limit = MaxDistance.make(maxDistance)
  const distance = levenshteinWithin(first, second, limit)

  return distance <= limit ? distance : undefined
}

function levenshteinWithin(first: string, second: string, limit?: EditLimit): number {
  const maxDistance = limit ?? Infinity

  if (first === second) {
    return 0
  }

  if (maxDistance === 0) {
    return Infinity
  }

  const firstPoints = Array.from(first)
  const secondPoints = Array.from(second)
  const [rows, columns] =
    firstPoints.length >= secondPoints.length ? [firstPoints, secondPoints] : [secondPoints, firstPoints]

  if (rows.length - columns.length > maxDistance) {
    return Infinity
  }

  if (columns.length === 0) {
    return rows.length
  }

  let previous = new Float64Array(columns.length + 1)
  let current = new Float64Array(columns.length + 1)
  const initialEnd = Math.min(columns.length, maxDistance)

  for (let column = 0; column <= initialEnd; column += 1) {
    previous[column] = column
  }

  if (initialEnd < columns.length) {
    previous[initialEnd + 1] = Infinity
  }

  for (let row = 1; row <= rows.length; row += 1) {
    const start = Math.max(1, row - maxDistance)
    const end = Math.min(columns.length, row + maxDistance)
    const point = rows[row - 1]

    // Put infinity just outside the band so a reused row cannot contribute stale scores.
    current[start - 1] = row <= maxDistance ? row : Infinity

    if (end < columns.length) {
      current[end + 1] = Infinity
    }

    let rowMinimum = current[start - 1]

    for (let column = start; column <= end; column += 1) {
      const substitutionCost = point === columns[column - 1] ? 0 : 1
      const distance = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + substitutionCost)

      current[column] = distance
      rowMinimum = Math.min(rowMinimum, distance)
    }

    // An edit path that finishes within the limit must cross this row within the limit.
    if (rowMinimum > maxDistance) {
      return Infinity
    }

    const completed = current

    current = previous
    previous = completed
  }

  return previous[columns.length]
}

/**
 * Minimum unit-cost insertions, deletions, substitutions, and adjacent transpositions
 * between Unicode code-point sequences. Uses a prefix matrix with O(mn) time and space
 * when both inputs are nonempty.
 */
export function damerauLevenshtein(first: string, second: string): number {
  if (first === second) {
    return 0
  }

  const firstPoints = Array.from(first)
  const secondPoints = Array.from(second)
  const [source, target] =
    firstPoints.length <= secondPoints.length ? [firstPoints, secondPoints] : [secondPoints, firstPoints]

  if (source.length === 0 || target.length === 0) {
    return source.length + target.length
  }

  return damerauLevenshteinPoints(source, target)
}

function damerauLevenshteinPoints(source: readonly string[], target: readonly string[]): number {
  const emptySource = new Float64Array(target.length + 1)

  for (let column = 1; column <= target.length; column += 1) {
    emptySource[column] = column
  }

  const distances = [emptySource]
  const lastSourcePosition = new Map<string, number>()

  for (let row = 1; row <= source.length; row += 1) {
    const sourcePoint = source[row - 1]
    const previous = distances[row - 1]
    const current = new Float64Array(target.length + 1)

    current[0] = row
    let lastMatchingColumn = 0

    for (let column = 1; column <= target.length; column += 1) {
      const targetPoint = target[column - 1]
      const earlierRow = lastSourcePosition.get(targetPoint) ?? 0
      const earlierColumn = lastMatchingColumn
      const matches = sourcePoint === targetPoint

      let distance = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + (matches ? 0 : 1))

      if (earlierRow > 0 && earlierColumn > 0) {
        // Delete between the source endpoints, swap them, then insert between the target endpoints.
        const transposition =
          distances[earlierRow - 1][earlierColumn - 1] + (row - earlierRow - 1) + 1 + (column - earlierColumn - 1)

        distance = Math.min(distance, transposition)
      }

      current[column] = distance

      if (matches) {
        lastMatchingColumn = column
      }
    }

    distances.push(current)
    lastSourcePosition.set(sourcePoint, row)
  }

  return distances[source.length][target.length]
}

/**
 * Exact unrestricted Damerau–Levenshtein distance within an inclusive limit, or undefined above it.
 * @throws {DistanceInvalidInputError} INVALID_MAX_DISTANCE when maxDistance is not a nonnegative safe integer.
 */
export function boundedDamerauLevenshtein(first: string, second: string, maxDistance: number): number | undefined {
  const limit = MaxDistance.make(maxDistance)

  if (first === second) {
    return 0
  }

  if (limit === 0) {
    return undefined
  }

  const left = Array.from(first)
  const right = Array.from(second)
  const [source, target] = left.length <= right.length ? [left, right] : [right, left]

  if (target.length - source.length > limit) {
    return undefined
  }

  if (source.length === 0) {
    return target.length
  }

  // For wide limits, the full matrix uses fewer cells than the padded band.
  const distance =
    limit + 3 >= target.length + 1
      ? damerauLevenshteinPoints(source, target)
      : damerauLevenshteinBand(source, target, limit)

  return distance <= limit ? distance : undefined
}

function damerauLevenshteinBand(source: readonly string[], target: readonly string[], limit: EditLimit): number {
  // The two prefix/suffix length gaps together must fit within the budget.
  // Store only those diagonals, with one infinity cell at either side.
  const lengthGap = target.length - source.length
  const lowerDiagonal = Math.ceil((lengthGap - limit) / 2)
  const upperDiagonal = Math.floor((lengthGap + limit) / 2)
  const stride = upperDiagonal - lowerDiagonal + 3
  const origin = 1 - lowerDiagonal
  const distances = new Float64Array((source.length + 1) * stride).fill(Infinity)
  const lastSourcePosition = new Map<string, number>()

  for (let column = 0; column <= upperDiagonal; column += 1) {
    distances[origin + column] = column
  }

  for (let row = 1; row <= source.length; row += 1) {
    const point = source[row - 1]
    const start = Math.max(1, row + lowerDiagonal)
    const end = Math.min(target.length, row + upperDiagonal)
    const offset = row * stride + origin - row

    // A swap can use the symbol just outside the band, even for a diagonal-only search.
    let lastMatchingColumn = start > 1 && target[start - 2] === point ? start - 1 : 0

    if (row + lowerDiagonal <= 0) {
      distances[offset] = row
    }

    for (let column = start; column <= end; column += 1) {
      const targetPoint = target[column - 1]
      const position = offset + column
      const earlierRow = lastSourcePosition.get(targetPoint) ?? 0
      const matches = point === targetPoint

      let distance = Math.min(
        distances[position - stride + 1] + 1,
        distances[position - 1] + 1,
        distances[position - stride] + (matches ? 0 : 1),
      )

      const swapDiagonal = lastMatchingColumn - earlierRow

      if (earlierRow > 0 && lastMatchingColumn > 0 && swapDiagonal >= lowerDiagonal && swapDiagonal <= upperDiagonal) {
        const beforeSwap = (earlierRow - 1) * stride + origin + lastMatchingColumn - earlierRow
        const transposition = distances[beforeSwap] + (row - earlierRow - 1) + 1 + (column - lastMatchingColumn - 1)

        distance = Math.min(distance, transposition)
      }

      distances[position] = distance

      if (matches) {
        lastMatchingColumn = column
      }
    }

    lastSourcePosition.set(point, row)
  }

  return distances[source.length * stride + origin + target.length - source.length]
}

/**
 * Number of differing positions in two strings with equal Unicode code-point counts.
 * @throws {DistanceInvalidInputError} UNEQUAL_STRING_LENGTHS when the code-point counts differ.
 */
export function hamming(first: string, second: string): number {
  const firstPoints = first[Symbol.iterator]()
  const secondPoints = second[Symbol.iterator]()

  let firstPoint = firstPoints.next()
  let secondPoint = secondPoints.next()
  let distance = 0

  while (!firstPoint.done && !secondPoint.done) {
    if (firstPoint.value !== secondPoint.value) {
      distance += 1
    }

    firstPoint = firstPoints.next()
    secondPoint = secondPoints.next()
  }

  if (firstPoint.done !== secondPoint.done) {
    throw new DistanceInvalidInputError('UNEQUAL_STRING_LENGTHS', 'strings must have the same code-point length')
  }

  return distance
}
