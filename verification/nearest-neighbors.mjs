import {
  diskAnn,
  hnsw,
  invertedFileFlat,
  invertedFileFlatClustered,
  invertedFileProductQuantization,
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

function observation({ candidates, neighbors }) {
  return [candidates, neighbors.map(({ id, squaredDistance }) => [id, squaredDistance])]
}

function ranking(scenario, build, probeLists, quantized = false) {
  return {
    pkg: 'nearest-neighbors',
    kinds: [],
    scenario,
    model: 'NearestNeighbors',
    actions: pairs.map((pair) => `append points ${pair.join(', ')}`),
    depth: 2,
    constants: `ProbeLists = ${probeLists ? 'TRUE' : 'FALSE'} Quantized = ${quantized ? 'TRUE' : 'FALSE'}`,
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
  ...[false, true].map((upperLayer) => ({
    pkg: 'nearest-neighbors',
    kinds: [],
    scenario: upperLayer ? 'hnsw/upper-layer-routing' : 'hnsw/width-one',
    constants: `UpperLayer = ${upperLayer ? 'TRUE' : 'FALSE'}`,
    model: 'HnswLine',
    actions: ['append gap 1', 'append gap 3'],
    depth: 3,
    replay(history) {
      const coordinates = [0, 2, 4, 6]
      for (const op of history) coordinates.push(coordinates.at(-1) + (op === 1 ? 1 : 3))
      const index = hnsw(
        coordinates.map((x) => [x]),
        { degree: 2, buildWidth: 5, seed: upperLayer ? 104 : 239 },
      )
      return [0, 3, 8, 19].map((q) => observation(index.search([q], { k: 1, searchWidth: 1 })))
    },
  })),
  {
    pkg: 'nearest-neighbors',
    kinds: [],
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
