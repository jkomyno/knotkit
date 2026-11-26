import {
  diskAnn,
  diskInvertedFileProductQuantization,
  hnsw,
  invertedFileFlat,
  invertedFileFlatClustered,
  invertedFileProductQuantization,
  NeighborCount,
} from '../problems/nearest-neighbors/src/index.ts'

const points = [
  [0, 0],
  [2, 2],
  [10, 0],
  [12, 2],
]
const pairs = [
  [0, 1],
  [1, 0],
  [2, 3],
  [3, 2],
]
const queries = [
  [[1, 1], 0, 2],
  [[11, 2], 2, 1],
  [[6, 1], 3, 1],
  [[0, 1], 2, 2],
  [[6, 1], 3, 2],
  [[11, 2], 12, 2],
]

const PLAN = { pkg: 'nearest-neighbors', kinds: [] }

function observation({ candidates, neighbors }) {
  return [candidates, neighbors.map(({ id, squaredDistance }) => [id, squaredDistance])]
}

function ranking(scenario, build, probeLists, quantized = false) {
  return {
    ...PLAN,
    scenario,
    model: 'NearestNeighbors',
    actions: pairs.map((pair) => `append points ${pair.join(', ')}`),
    depth: 2,
    constants: `ProbeLists = ${probeLists ? 'TRUE' : 'FALSE'} Quantized = ${quantized ? 'TRUE' : 'FALSE'} Filtered = FALSE`,
    async replay(history) {
      const vectors = [...points, ...history.flatMap((op) => pairs[op - 1].map((id) => points[id]))]
      const index = await build(vectors)

      try {
        const results = []

        for (const [query, k, probes] of queries) {
          const options = probeLists ? { k, probes } : { k, searchWidth: vectors.length }

          results.push(observation(await index.search(query, options)))
        }

        return results
      } finally {
        await index.close?.()
      }
    },
  }
}

const filteredQueries = [
  [[0, 0], 0, 1, (point) => point[0] >= 10],
  [[0, 0], 3, 4, (point) => point[0] >= 10],
  [[11, 2], 2, 3, (_, id) => id % 2 === 0],
  [[6, 1], 2, 2, () => true],
  [[0, 1], 3, 1, () => false],
  [[11, 2], 12, 8, () => true],
]

export const nearestNeighbors = [
  ranking('hnsw/full-width', (v) => hnsw(v, { degree: v.length, seed: 0 }), false),
  ranking('diskann/full-width', (v) => diskAnn(v, { ramBudgetBytes: 4096, degree: 2, codewords: 1 }), false),
  ranking('inverted-file-flat', (v) => invertedFileFlat(v, { clusters: 2 }), true),
  ranking('inverted-file-flat-clustered', (v) => invertedFileFlatClustered(v, { clusters: 2 }), true),
  ...[1, 2].map((codewords) =>
    ranking(
      `inverted-file-product-quantization/${codewords}-codewords`,
      (v) => invertedFileProductQuantization(v, { clusters: 2, subquantizers: 2, codewords }),
      true,
      codewords === 1,
    ),
  ),
  {
    ...PLAN,
    scenario: 'disk-inverted-file-product-quantization/eligible-ids',
    model: 'NearestNeighbors',
    actions: pairs.map((pair) => `append points ${pair.join(', ')}`),
    depth: 2,
    constants: 'ProbeLists = FALSE Quantized = TRUE Filtered = TRUE',
    async replay(history) {
      const vectors = [...points, ...history.flatMap((op) => pairs[op - 1].map((id) => points[id]))]

      await using index = await diskInvertedFileProductQuantization(vectors, {
        clusters: 2,
        subquantizers: 2,
        codewords: 1,
        ramBudgetBytes: 4096,
      })
      const results = []

      for (const [query, k, rerank, eligible] of filteredQueries) {
        const ids = vectors.flatMap((point, id) => (eligible(point, id) ? [id] : []))
        const result = await index.search(query, { k: NeighborCount.make(k), eligibleIds: ids, rerank })
        const [candidates, hits] = observation(result)

        results.push([candidates, result.quantizedCandidates, hits])
      }

      return results
    },
  },
  ...[false, true].map((upperLayer) => ({
    ...PLAN,
    scenario: upperLayer ? 'hnsw/upper-layer-routing' : 'hnsw/width-one',
    constants: `UpperLayer = ${upperLayer ? 'TRUE' : 'FALSE'}`,
    model: 'HnswLine',
    actions: ['append gap 1', 'append gap 3'],
    depth: 3,
    replay(history) {
      const coordinates = [0, 2, 4, 6]

      for (const op of history) {
        coordinates.push(coordinates.at(-1) + (op === 1 ? 1 : 3))
      }

      const index = hnsw(
        coordinates.map((x) => [x]),
        { degree: 2, buildWidth: 5, seed: upperLayer ? 104 : 239 },
      )

      return [0, 3, 8, 19].map((q) => observation(index.search([q], { k: 1, searchWidth: 1 })))
    },
  })),
  {
    ...PLAN,
    scenario: 'hnsw/pruned-duplicates',
    model: 'HnswDuplicates',
    actions: ['append one duplicate', 'append two duplicates'],
    depth: 3,
    replay(history) {
      const n = history.reduce((sum, op) => sum + op, 4)
      const index = hnsw(
        Array.from({ length: n }, () => [0]),
        { degree: 2, buildWidth: 5, seed: 239 },
      )

      return [n, 1].map((k) => observation(index.search([0], { k, searchWidth: k })))
    },
  },
]
