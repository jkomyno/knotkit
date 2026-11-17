import { layoutsFor } from 'src'
import {
  decompressedByteLength,
  fixtureByteLength,
  fixtureNamed,
  fixtureSha256,
  listFixtureFiles,
  loadFixtures,
} from '../support/fixtures'
import { countParallelEdges } from '../support/parallel-edges'

const fixtures = loadFixtures()

/** What one vendored network must still be, byte for byte and shape for shape. */
interface Inventory {
  readonly fileName: string
  readonly fileBytes: number
  readonly decompressedBytes: number
  readonly sha256: string
  readonly vertexCount: number
  readonly edgeCount: number
  readonly parallelEdges: number
  readonly minWeight: number
  readonly maxWeight: number
}

const INVENTORY: readonly Inventory[] = [
  {
    fileName: 'rome99.gr',
    fileBytes: 135_634,
    decompressedBytes: 135_634,
    sha256: 'cbc914b1d02327c2ea788b6f68a332995feadbdc97c1c7890c5e6272152f099d',
    vertexCount: 3_354,
    edgeCount: 8_870,
    parallelEdges: 11,
    minWeight: 1,
    maxWeight: 12_711,
  },
  {
    fileName: 'USA-road-d.NY.gr.gz',
    fileBytes: 3_667_907,
    decompressedBytes: 14_437_459,
    sha256: '7b2446c7ffe6179efbc42af6812448e8cb782f12968ca2bb1d50d979343056d4',
    vertexCount: 264_347,
    edgeCount: 733_846,
    parallelEdges: 3_746,
    minWeight: 1,
    maxWeight: 36_946,
  },
]

describe('challenge 9 road networks', () => {
  it('vendors both networks and their provenance record, and nothing else', () => {
    expect(fixtures.map(({ fileName }) => fileName)).toEqual(['rome99.gr', 'USA-road-d.NY.gr.gz'])
    expect(listFixtureFiles()).toEqual(['PROVENANCE.md', 'USA-road-d.NY.gr.gz', 'rome99.gr'])
  })

  it.each(INVENTORY)('pins $fileName at its upstream bytes', (inventory) => {
    expect(fixtureByteLength(inventory.fileName)).toBe(inventory.fileBytes)
    expect(decompressedByteLength(inventory.fileName)).toBe(inventory.decompressedBytes)
    expect(fixtureSha256(inventory.fileName)).toBe(inventory.sha256)
  })

  it.each(INVENTORY)('parses $fileName into the shape its header declares', (inventory) => {
    const network = fixtureNamed(inventory.fileName).load()
    let minWeight = Infinity
    let maxWeight = -Infinity

    for (const weight of network.weights) {
      minWeight = Math.min(minWeight, weight)
      maxWeight = Math.max(maxWeight, weight)
    }

    expect(network.vertexCount).toBe(inventory.vertexCount)
    expect(network.sources.length).toBe(inventory.edgeCount)
    expect(network.targets.length).toBe(inventory.edgeCount)
    expect(network.weights.length).toBe(inventory.edgeCount)
    expect(minWeight).toBe(inventory.minWeight)
    expect(maxWeight).toBe(inventory.maxWeight)
    expect(countParallelEdges(network)).toBe(inventory.parallelEdges)
  })

  it.each(INVENTORY)('leaves the isolated vertex 0 untouched in $fileName', (inventory) => {
    const network = fixtureNamed(inventory.fileName).load()

    let touchesZero = false

    for (let edge = 0; edge < network.sources.length; edge += 1) {
      if (network.sources[edge] === 0 || network.targets[edge] === 0) {
        touchesZero = true
      }
    }

    expect(touchesZero).toBe(false)
  })

  it('derives the layout filter from the edge columns, not from the fixture record', () => {
    for (const inventory of INVENTORY) {
      const network = fixtureNamed(inventory.fileName).load()
      const hasParallelEdges = countParallelEdges(network) > 0

      expect(hasParallelEdges).toBe(true)
      expect(layoutsFor({ vertexCount: network.vertexCount, hasParallelEdges }).map(({ kind }) => kind)).toEqual([
        'compressed-sparse-row',
        'adjacency-list',
      ])
    }
  })
})
