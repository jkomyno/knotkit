import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { splitmix32, uniformInt } from '@knotkit/prng'

export interface VectorDataset {
  readonly vectors: number[][]
  readonly queries: number[][]
}

export interface Fixture {
  readonly name: string
  readonly load: (querySeed?: number) => VectorDataset
  readonly queries: (querySeed: number) => number[][]
}

export const FIXTURES_DIRECTORY: URL = new URL('../../fixtures/', import.meta.url)

export function sha256Hex(bytes: string | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function sample(centers: readonly number[][], count: number, seed: number): number[][] {
  const random = splitmix32(seed)
  return Array.from({ length: count }, () => {
    const center = centers[uniformInt(random, centers.length)]
    return center.map((coordinate) => coordinate + uniformInt(random, 49) - 24)
  })
}

function readCenters(name: string): number[][] {
  return readFileSync(new URL(name, FIXTURES_DIRECTORY), 'utf8')
    .trim()
    .split('\n')
    .map((row) => row.split(',').map(Number))
}

export function loadFixtures(): readonly Fixture[] {
  const name = 'mixture-centers.csv'
  return [
    {
      name,
      load: (querySeed = 20_261_120) => {
        const centers = readCenters(name)
        return {
          vectors: sample(centers, 2_048, 20_261_119),
          queries: sample(centers, 64, querySeed),
        }
      },
      queries: (querySeed) => sample(readCenters(name), 64, querySeed),
    },
  ]
}
