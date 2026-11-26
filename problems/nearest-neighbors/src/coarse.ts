import type { ClusterPostings } from './injection'
import { invalidOptions } from './errors'
import { packedPostings } from './injectables'
import { type CoarseOptions, type SearchOptions, type Vector, squaredDistance, topK } from './search'
import { assertVector, corpusDimensions } from './validation'

const DEFAULT_ITERATIONS = 12

export function resolveIterations(requested: number | undefined): number {
  const iterations = requested ?? DEFAULT_ITERATIONS

  if (!Number.isSafeInteger(iterations) || iterations < 1) {
    throw invalidOptions('iterations must be a positive safe integer')
  }

  return iterations
}

interface Clustering {
  readonly centroids: number[][]
  readonly assignments: number[]
}

interface CoarseSettings {
  readonly dimensions: number
  readonly clusters: number
  readonly iterations: number
}

function nearest(vector: Vector, centroids: readonly Vector[]): number {
  let best = 0
  let minimum = squaredDistance(vector, centroids[0])

  for (let i = 1; i < centroids.length; i += 1) {
    const distance = squaredDistance(vector, centroids[i])

    if (distance < minimum) {
      best = i
      minimum = distance
    }
  }

  return best
}

function seedCentroids(vectors: readonly Vector[], clusters: number): number[][] {
  const centroids = [Array.from(vectors[0])]
  const minima = new Float64Array(vectors.length).fill(Infinity)

  while (centroids.length < clusters) {
    const last = centroids[centroids.length - 1]

    let furthest = 0

    for (let i = 0; i < vectors.length; i += 1) {
      minima[i] = Math.min(minima[i], squaredDistance(vectors[i], last))

      if (minima[i] > minima[furthest]) {
        furthest = i
      }
    }

    centroids.push(Array.from(vectors[furthest]))
  }

  return centroids
}

export function trainKMeans(vectors: readonly Vector[], clusters: number, iterations: number): Clustering {
  const centroids = seedCentroids(vectors, clusters)
  const assignments = Array.from({ length: vectors.length }, () => -1)

  for (let pass = 0; pass < iterations; pass += 1) {
    const counts = new Uint32Array(clusters)
    const sums = centroids.map((center) => new Float64Array(center.length))

    let changed = false

    for (let i = 0; i < vectors.length; i += 1) {
      const vector = vectors[i]
      const cluster = nearest(vector, centroids)

      if (cluster !== assignments[i]) {
        changed = true
      }

      assignments[i] = cluster
      counts[cluster] += 1

      for (let d = 0; d < vector.length; d += 1) {
        sums[cluster][d] += vector[d]
      }
    }

    if (!changed) {
      return { centroids, assignments }
    }

    for (let c = 0; c < clusters; c += 1) {
      if (counts[c] === 0) {
        continue
      }

      for (let d = 0; d < centroids[c].length; d += 1) {
        centroids[c][d] = sums[c][d] / counts[c]
      }
    }
  }

  return { centroids, assignments: vectors.map((vector) => nearest(vector, centroids)) }
}

export function coarseSettings(vectors: readonly Vector[], options: CoarseOptions): CoarseSettings {
  const dimensions = corpusDimensions(vectors)
  const { clusters } = options

  if (!Number.isSafeInteger(clusters) || clusters < 1 || clusters > vectors.length) {
    throw invalidOptions('clusters must be an integer between one and the corpus size')
  }

  return { dimensions, clusters, iterations: resolveIterations(options.iterations) }
}

export function trainCoarse(vectors: readonly Vector[], options: CoarseOptions): Clustering & CoarseSettings {
  const settings = coarseSettings(vectors, options)

  return { ...trainKMeans(vectors, settings.clusters, settings.iterations), ...settings }
}

export function clusterOrder(
  lists: ClusterPostings,
  clusters: number,
  size: number,
): { readonly ids: Uint32Array; readonly offsets: Uint32Array } {
  const ids = new Uint32Array(size)
  const offsets = new Uint32Array(clusters + 1)

  let row = 0

  for (let cluster = 0; cluster < clusters; cluster += 1) {
    for (const id of lists.postings(cluster)) {
      ids[row] = id
      row += 1
    }

    offsets[cluster + 1] = row
  }

  return { ids, offsets }
}

interface ClusterRows extends CoarseSettings {
  readonly assignments: readonly number[]
  readonly centroids: readonly Float64Array[]
  readonly ids: Uint32Array
  readonly offsets: Uint32Array
}

export function clusterRows(vectors: readonly Vector[], options: CoarseOptions): ClusterRows {
  const coarse = trainCoarse(vectors, options)
  const centroids = coarse.centroids.map((center) => Float64Array.from(center))
  const { ids, offsets } = clusterOrder(packedPostings(coarse.assignments), centroids.length, vectors.length)

  return { ...coarse, centroids, ids, offsets }
}

export function probeClusters(centroids: readonly Vector[], query: Vector, options: SearchOptions): number[] {
  assertVector(query, centroids[0].length, 'INVALID_QUERY')
  const { probes } = options

  if (!Number.isSafeInteger(probes) || probes < 1 || probes > centroids.length) {
    throw invalidOptions('probes must be an integer between one and the cluster count')
  }

  if (options.k === 0) {
    return []
  }

  const best = topK(probes)

  for (let c = 0; c < centroids.length; c += 1) {
    best.add(c, squaredDistance(query, centroids[c]))
  }

  return best.neighbors().map((hit) => hit.id)
}
