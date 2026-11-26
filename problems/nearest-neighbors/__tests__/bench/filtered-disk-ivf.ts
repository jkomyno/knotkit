import assert from 'node:assert/strict'
import { denseBitset } from 'knotkit/bitset'
import { splitmix32 } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'
import { clusterRows, probeClusters } from '../../src/coarse'
import { trainProductCodes } from '../../src/product-codes'
import { recordCoordinates, writeVectorRecords } from '../../src/record-file'
import { squaredDistance, topK, type Vector } from '../../src/search'
import { diskInvertedFileProductQuantization } from '../../src/index'
import { countHits } from '../support/measurement'
import { searchDataset, siftDirectory } from '../support/search-datasets'
import { K, TRAINING } from '../support/workloads'

const directory = siftDirectory(process.argv)
const { vectors, heldOut } = await searchDataset(directory)
const training = directory ? { clusters: 32, iterations: 6, subquantizers: 16, codewords: 32 } : TRAINING
const { dimensions, iterations, centroids, assignments, ids, offsets } = clusterRows(vectors, training)
const codes = trainProductCodes(
  vectors,
  dimensions,
  training.subquantizers,
  training.codewords,
  iterations,
  (id) => centroids[assignments[id]],
)
const rowsById = new Uint32Array(ids.length)

for (const [row, id] of ids.entries()) {
  rowsById[id] = row
}

const residentBytes =
  ids.byteLength +
  offsets.byteLength +
  rowsById.byteLength +
  centroids.length * dimensions * Float64Array.BYTES_PER_ELEMENT +
  codes.byteLength

const diskOptions = { ...training, ramBudgetBytes: residentBytes }
await using baseline = {
  file: await writeVectorRecords(vectors, dimensions, ids, diskOptions, residentBytes),
  async [Symbol.asyncDispose]() {
    await this.file.close()
  },
}
await using index = await diskInvertedFileProductQuantization(vectors, diskOptions)
assert.equal(baseline.file.cacheBytes, 0)
assert.equal(index.cacheBytes, 0)

const seed = 20_261_121
const scattered = shuffled(splitmix32(seed), Array.from(ids))
const members = centroids.map((): number[] => [])

for (const id of scattered) {
  members[assignments[id]].push(id)
}

const scenarios = ['scattered', 'near-centroids', 'far-centroids'] as const
const fractions = [0.001, 0.01, 0.1, 0.3] as const
const probes = 4
const rerank = 64

interface Plan {
  readonly name: string
  readonly filterBeforeScoring: boolean
  readonly eligibleClustersOnly: boolean
  readonly probes: number
  readonly oversample: boolean
}

const plans: readonly Plan[] = [
  { name: 'post-PQ/4', filterBeforeScoring: false, eligibleClustersOnly: false, probes, oversample: false },
  {
    name: 'post-PQ/all+oversample',
    filterBeforeScoring: false,
    eligibleClustersOnly: false,
    probes: centroids.length,
    oversample: true,
  },
  { name: 'pre-PQ/4', filterBeforeScoring: true, eligibleClustersOnly: false, probes, oversample: false },
  { name: 'pre-PQ/eligible-4', filterBeforeScoring: true, eligibleClustersOnly: true, probes, oversample: false },
  {
    name: 'pre-PQ/all',
    filterBeforeScoring: true,
    eligibleClustersOnly: false,
    probes: centroids.length,
    oversample: false,
  },
]
const locatedBudgets = [64, 256, 512] as const

function candidates(
  plan: Plan,
  query: Vector,
  ordered: readonly number[],
  eligible: readonly number[],
  mask: ReturnType<typeof denseBitset>,
) {
  const clusterOrder = plan.eligibleClustersOnly ? ordered.filter((cluster) => eligible.includes(cluster)) : ordered
  const limit = plan.oversample ? Math.min(ids.length, Math.ceil((rerank * ids.length) / mask.size)) : rerank
  const shortlist = topK(limit)

  let postingRows = 0
  let pqScores = 0

  for (const cluster of clusterOrder.slice(0, plan.probes)) {
    let score: ReturnType<typeof codes.scorer> | undefined

    for (let row = offsets[cluster]; row < offsets[cluster + 1]; row += 1) {
      const id = ids[row]

      postingRows += 1

      if (plan.filterBeforeScoring && !mask.has(id)) {
        continue
      }

      score ??= codes.scorer(query, centroids[cluster])
      pqScores += 1
      shortlist.add(id, score(id))
    }
  }

  const rows = shortlist
    .neighbors()
    .filter(({ id }) => mask.has(id))
    .map(({ id }) => rowsById[id])

  return { rows, postingRows, pqScores }
}

async function scoreExact(query: Vector, rows: readonly number[]) {
  return baseline.file.read(async (reader) => {
    const best = topK(K)

    await reader.visit(rows, (row, bytes, offset) => {
      best.add(ids[row], squaredDistance(query, recordCoordinates(bytes, offset, dimensions)))
    })
    return { neighbors: best.neighbors(), pageReads: reader.pageReads, candidates: rows.length }
  })
}

function emptyTotals(name: string) {
  return { name, found: 0, hits: 0, postingRows: 0, pqScores: 0, exactScores: 0, pages: 0 }
}

const results = []

for (const fraction of fractions) {
  const matches = Math.max(1, Math.floor(vectors.length * fraction))
  const expectedCount = Math.min(K, matches)

  for (const scenario of scenarios) {
    const totals = [
      ...plans.map(({ name }) => emptyTotals(name)),
      ...locatedBudgets.map((budget) => emptyTotals(`located-PQ/${budget}`)),
      emptyTotals('exact-matches'),
    ]

    for (const query of heldOut.queries) {
      const ordered = probeClusters(centroids, query, { k: K, probes: centroids.length })
      const matchingIds = (
        scenario === 'scattered'
          ? scattered
          : (scenario === 'near-centroids' ? ordered : ordered.toReversed()).flatMap((cluster) => members[cluster])
      ).slice(0, matches)
      const mask = denseBitset({ items: matchingIds })
      const eligible = [...new Set(matchingIds.map((id) => assignments[id]))]
      const reference = matchingIds
        .map((id) => ({ id, squaredDistance: squaredDistance(query, vectors[id]) }))
        .toSorted((a, b) => a.squaredDistance - b.squaredDistance || a.id - b.id)
        .slice(0, K)
      const truthIds = new Set(reference.map(({ id }) => id))

      assert.equal(truthIds.size, expectedCount)
      let allClusterNeighbors

      for (const [i, total] of totals.entries()) {
        const plan = plans[i]
        const locatedBudget = locatedBudgets[i - plans.length]
        const selection = plan ? candidates(plan, query, ordered, eligible, mask) : undefined
        const result = selection
          ? await scoreExact(query, selection.rows)
          : await index.search(query, { k: K, eligibleIds: mask, rerank: locatedBudget ?? matches })
        const { neighbors, pageReads } = result

        assert.ok(neighbors.every(({ id }) => mask.has(id)))

        if (plan?.name === 'pre-PQ/all') {
          allClusterNeighbors = neighbors
        } else if (locatedBudget === rerank) {
          assert.deepEqual(neighbors, allClusterNeighbors)
        } else if (!plan && !locatedBudget) {
          assert.deepEqual(neighbors, reference)
        }

        total.found += neighbors.length
        total.hits += countHits(neighbors, truthIds)
        total.postingRows += selection?.postingRows ?? 0
        total.pqScores += 'quantizedCandidates' in result ? result.quantizedCandidates : (selection?.pqScores ?? 0)
        total.exactScores += result.candidates
        total.pages += pageReads
      }
    }

    const queries = heldOut.queries.length

    for (const total of totals) {
      results.push({
        scenario,
        matches,
        plan: total.name,
        recall: total.hits / (expectedCount * queries),
        fill: total.found / (expectedCount * queries),
        postingRows: total.postingRows / queries,
        pqScores: total.pqScores / queries,
        exactScores: total.exactScores / queries,
        pages: total.pages / queries,
      })
    }
  }
}

console.log(
  JSON.stringify(
    {
      dataset: directory ? 'SIFT10K' : 'mixture',
      vectors: vectors.length,
      dimensions,
      queries: heldOut.queries.length,
      clusters: centroids.length,
      k: K,
      probes,
      rerank,
      seed,
      results,
    },
    null,
    2,
  ),
)
