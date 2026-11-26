import { trainKMeans } from './coarse'
import { invalidOptions } from './errors'
import { squaredDistance, type Vector } from './search'

export interface ProductCodes {
  readonly byteLength: number
  /** Asymmetric distance computation (Jégou, Douze and Schmid, 2011). */
  readonly scorer: (query: Vector, center?: Vector) => (id: number) => number
}

function block(vector: Vector, center: Vector | undefined, offset: number, width: number): number[] {
  return Array.from({ length: width }, (_, i) => vector[offset + i] - (center?.[offset + i] ?? 0))
}

export function assertProductGeometry(
  dimensions: number,
  subquantizers: number,
  codewords: number,
  trainingSize: number,
): void {
  if (!Number.isInteger(subquantizers) || subquantizers < 1 || dimensions % subquantizers !== 0) {
    throw invalidOptions('subquantizers must be a positive divisor of the vector dimension')
  }

  if (!Number.isInteger(codewords) || codewords < 1 || codewords > Math.min(256, trainingSize)) {
    throw invalidOptions('codewords must be between 1 and the smaller of 256 and the number of vectors')
  }
}

export function trainProductCodes(
  vectors: readonly Vector[],
  dimensions: number,
  subquantizers: number,
  codewords: number,
  iterations: number,
  centerOf?: (id: number) => Vector,
): ProductCodes {
  assertProductGeometry(dimensions, subquantizers, codewords, vectors.length)
  const width = dimensions / subquantizers
  const codes = new Uint8Array(vectors.length * subquantizers)
  const books = new Float64Array(dimensions * codewords)

  for (let m = 0; m < subquantizers; m += 1) {
    const blocks = vectors.map((vector, id) => block(vector, centerOf?.(id), m * width, width))
    const { centroids, assignments } = trainKMeans(blocks, codewords, iterations)

    for (let c = 0; c < codewords; c += 1) {
      books.set(centroids[c], (m * codewords + c) * width)
    }

    for (let id = 0; id < vectors.length; id += 1) {
      codes[id * subquantizers + m] = assignments[id]
    }
  }

  return packedCodes(codes, books, subquantizers, codewords, width)
}

function packedCodes(
  codes: Uint8Array,
  books: Float64Array,
  subquantizers: number,
  codewords: number,
  width: number,
): ProductCodes {
  function scorer(query: Vector, center?: Vector): (id: number) => number {
    const table = new Float64Array(subquantizers * codewords)

    for (let m = 0; m < subquantizers; m += 1) {
      const q = block(query, center, m * width, width)

      for (let c = 0; c < codewords; c += 1) {
        const slot = m * codewords + c

        table[slot] = squaredDistance(q, books, slot * width)
      }
    }

    return (id) => {
      let distance = 0

      for (let m = 0; m < subquantizers; m += 1) {
        distance += table[m * codewords + codes[id * subquantizers + m]]
      }

      return distance
    }
  }

  return { byteLength: codes.byteLength + books.byteLength, scorer }
}
