export interface IntegerCandidate {
  readonly features: readonly number[]
  readonly quality: number
}

export interface WeightedSubset {
  readonly indices: readonly number[]
  readonly weight: number
}

/** Enumerate fixed-size subsets of a tiny fixture in lexicographic order. */
export function* subsets(populationSize: number, subsetSize: number, start = 0): IterableIterator<readonly number[]> {
  if (subsetSize === 0) {
    yield []
    return
  }

  for (let index = start; index <= populationSize - subsetSize; index += 1) {
    for (const tail of subsets(populationSize, subsetSize - 1, index + 1)) {
      yield [index, ...tail]
    }
  }
}

function dot(left: readonly bigint[], right: readonly bigint[]): bigint {
  return left.reduce((sum, value, index) => sum + value * right[index], 0n)
}

/** Bareiss elimination on an integer Gram matrix. Each division is exact. */
function gramDeterminant(vectors: readonly (readonly bigint[])[]): bigint {
  const size = vectors.length

  if (size === 0) {
    return 1n
  }

  const gram = vectors.map((left) => vectors.map((right) => dot(left, right)))

  let previous = 1n

  for (let column = 0; column < size - 1; column += 1) {
    const pivot = gram[column][column]

    // A zero leading Gram minor implies the corresponding vectors are dependent.
    if (pivot === 0n) {
      return 0n
    }

    for (let row = column + 1; row < size; row += 1) {
      for (let next = column + 1; next < size; next += 1) {
        gram[row][next] = (pivot * gram[row][next] - gram[row][column] * gram[column][next]) / previous
      }
    }

    previous = pivot
  }

  return gram[size - 1][size - 1]
}

/** Compute exact determinant numerators before converting the normalized weights to binary64. */
export function subsetWeights(candidates: readonly IntegerCandidate[], subsetSize: number): readonly WeightedSubset[] {
  const rows = candidates.map(({ features, quality }) => {
    const vector = features.map((coordinate) => BigInt(coordinate))

    return { vector, squaredLength: dot(vector, vector), quality: BigInt(quality) }
  })

  return Array.from(subsets(rows.length, subsetSize), (indices) => {
    const selected = indices.map((index) => rows[index])
    const determinant = gramDeterminant(selected.map(({ vector }) => vector))
    const qualityProduct = selected.reduce((product, row) => product * row.quality, 1n)
    const squaredLengthProduct = selected.reduce((product, row) => product * row.squaredLength, 1n)

    return { indices, weight: Number(determinant * qualityProduct) / Number(squaredLengthProduct) }
  })
}
