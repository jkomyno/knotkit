import { DistanceInvalidInputError } from './errors'

export interface LevenshteinCosts {
  readonly insertion: number
  readonly deletion: number
  /** Cost of aligning two different code points, in source-to-target order. */
  readonly substitution: number | ((from: string, to: string) => number)
}

function editCost(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new DistanceInvalidInputError('INVALID_EDIT_COST', 'edit costs must be finite and nonnegative')
  }

  return value === 0 ? 0 : value
}

/**
 * Minimum cost of aligning two Unicode code-point sequences. Matches cost zero. Each
 * aligned mismatch costs one substitution. The score can be directional or overflow to Infinity.
 * A substitution callback must be deterministic and free of side effects.
 * @throws {DistanceInvalidInputError} INVALID_EDIT_COST for a supplied or evaluated negative, infinite, or NaN cost.
 */
export function weightedLevenshtein(first: string, second: string, costs: LevenshteinCosts): number {
  const insertion = editCost(costs.insertion)
  const deletion = editCost(costs.deletion)
  const substitution = typeof costs.substitution === 'number' ? editCost(costs.substitution) : costs.substitution

  if (first === second) {
    return 0
  }

  const source = Array.from(first)
  const target = Array.from(second)

  let start = 0
  let sourceEnd = source.length
  let targetEnd = target.length

  // Pairing equal end points costs zero. If one was paired farther in, move its
  // partner to the unmatched position at the same insertion or deletion cost.
  const shorterLength = Math.min(sourceEnd, targetEnd)

  while (start < shorterLength && source[start] === target[start]) {
    start += 1
  }

  while (sourceEnd > start && targetEnd > start && source[sourceEnd - 1] === target[targetEnd - 1]) {
    sourceEnd -= 1
    targetEnd -= 1
  }

  if (sourceEnd === start || targetEnd === start) {
    return (sourceEnd - start) * deletion + (targetEnd - start) * insertion
  }

  const forward = sourceEnd >= targetEnd
  const rowPoints = forward ? source : target
  const columnPoints = forward ? target : source
  const rowLength = (forward ? sourceEnd : targetEnd) - start
  const columnLength = (forward ? targetEnd : sourceEnd) - start
  const across = forward ? insertion : deletion
  const down = forward ? deletion : insertion
  const scores = new Float64Array(columnLength + 1)

  for (let column = 1; column <= columnLength; column += 1) {
    scores[column] = column * across
  }

  for (let row = 1; row <= rowLength; row += 1) {
    const rowPoint = rowPoints[start + row - 1]

    let diagonal = scores[0]
    let left = row * down

    scores[0] = left

    for (let column = 1; column <= columnLength; column += 1) {
      const columnPoint = columnPoints[start + column - 1]
      const above = scores[column]

      let cost = 0

      if (rowPoint !== columnPoint) {
        cost =
          typeof substitution === 'number'
            ? substitution
            : editCost(forward ? substitution(rowPoint, columnPoint) : substitution(columnPoint, rowPoint))
      }

      left = Math.min(above + down, left + across, diagonal + cost)
      scores[column] = left
      diagonal = above
    }
  }

  return scores[columnLength]
}
