import { readFileSync } from 'node:fs'
import { sha256Hex } from 'knotkit/testing'
import { describe, it, expect } from 'bun:test'
import { exactNeighbors } from '../support/exact-neighbors'
import { FIXTURES_DIRECTORY, loadFixtures } from '../support/fixtures'
import { K, PROBES, TRAINING, buildWorkloads } from '../support/workloads'

const fixture = loadFixtures()[0]
const { vectors, queries } = fixture.load()

const MIN_PQ_RECALL = 0.25
const truth = queries.map((query) => exactNeighbors(vectors, query, K))
const rows = buildWorkloads(vectors).map((row) => ({ ...row, results: queries.map(row.search) }))

describe('nearest-neighbor conformance', () => {
  it('pins the center inventory, corpus, and held-out query stream', async () => {
    expect(await sha256Hex(readFileSync(new URL(fixture.name, FIXTURES_DIRECTORY)))).toBe(
      '9ce240639ee26c69840000b0839b55de9a2f7d9af78ee5ecd0c4e7ad2c0412d0',
    )
    expect(await sha256Hex(JSON.stringify(vectors))).toBe(
      'b63afa6736e3c3c6da532bd17aa7ae54cc1999bf37183750057e814752e8ef19',
    )
    expect(await sha256Hex(JSON.stringify(queries))).toBe(
      'bc1eec0cbdb8603f43656d3fc5c4ca1a183287568fc73b3a36dca69d505e7b5d',
    )
  })

  it('returns the independently sorted top ten for exhaustive search and both fully probed flat layouts', () => {
    const exactRows = rows.filter(
      (row) => row.probes === null || (row.probes === TRAINING.clusters && row.kind.startsWith('inverted-file-flat')),
    )

    for (const row of exactRows) {
      expect(row.results.map((result) => result.neighbors)).toEqual(truth)
      expect(row.results.every((result) => result.candidates === vectors.length)).toBe(true)
    }
  })

  it.each(PROBES)('visits the same candidate counts across layouts with %i probes', (probes) => {
    const matching = rows.filter((row) => row.probes === probes)
    const postings = matching.find((row) => row.kind === 'inverted-file-flat')!
    const clustered = matching.find((row) => row.kind === 'inverted-file-flat-clustered')!

    expect(clustered.results).toEqual(postings.results)
    const counts = postings.results.map((result) => result.candidates)

    for (const row of matching) {
      expect(row.results.map((result) => result.candidates)).toEqual(counts)
    }

    expect(
      counts.every((count) => (probes === TRAINING.clusters ? count === vectors.length : count < vectors.length)),
    ).toBe(true)
  })

  it('retrieves relevant neighbors with compressed scores on held-out queries', () => {
    const pq = rows.find(
      (row) => row.kind === 'inverted-file-product-quantization' && row.probes === TRAINING.clusters,
    )!

    let hits = 0

    for (const [i, result] of pq.results.entries()) {
      const expectedIds = new Set(truth[i].map((hit) => hit.id))

      expect(new Set(result.neighbors.map((hit) => hit.id)).size).toBe(K)
      hits += result.neighbors.filter((hit) => expectedIds.has(hit.id)).length
    }

    expect(hits / (K * queries.length)).toBeGreaterThan(MIN_PQ_RECALL)
  })
})
