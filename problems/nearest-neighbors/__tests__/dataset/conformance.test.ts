import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { FIXTURES_DIRECTORY, loadFixtures } from '../support/fixtures'
import { K, PROBES, TRAINING, buildWorkloads } from '../support/workloads'

const fixture = loadFixtures()[0]
const { vectors, queries } = fixture.load()

// Deliberately scan and sort the raw records independently of the production distance and top-k helpers.
const truth = queries.map((query) =>
  vectors
    .map((row, id) => ({
      id,
      squaredDistance: row.reduce((sum, value, axis) => sum + (value - query[axis]) ** 2, 0),
    }))
    .toSorted((a, b) => a.squaredDistance - b.squaredDistance || a.id - b.id)
    .slice(0, K),
)
const rows = buildWorkloads(vectors).map((row) => ({ ...row, results: queries.map(row.search) }))

function digest(bytes: string | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

describe('nearest-neighbor conformance', () => {
  it('pins the center inventory, corpus, and held-out query stream', () => {
    expect(readdirSync(FIXTURES_DIRECTORY)).toEqual([fixture.name])
    expect(digest(readFileSync(new URL(fixture.name, FIXTURES_DIRECTORY)))).toBe(
      '9ce240639ee26c69840000b0839b55de9a2f7d9af78ee5ecd0c4e7ad2c0412d0',
    )
    expect(digest(JSON.stringify(vectors))).toBe('b63afa6736e3c3c6da532bd17aa7ae54cc1999bf37183750057e814752e8ef19')
    expect(digest(JSON.stringify(queries))).toBe('bc1eec0cbdb8603f43656d3fc5c4ca1a183287568fc73b3a36dca69d505e7b5d')
    expect(vectors).toHaveLength(2_048)
    expect(queries).toHaveLength(64)
    expect(vectors.every((vector) => vector.length === 8)).toBe(true)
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
    for (const row of matching) expect(row.results.map((result) => result.candidates)).toEqual(counts)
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
    // This corpus-specific floor catches rankings that have lost most of their distance signal.
    expect(hits / (K * queries.length)).toBeGreaterThan(0.25)
  })
})
