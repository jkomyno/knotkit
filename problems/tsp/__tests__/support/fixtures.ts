import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type TspInstance, parseTspInstance } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

function readFixture(path: string): string {
  return readFileSync(path, 'utf8')
}

function fixtureNames(pattern: RegExp): string[] {
  return readdirSync(fixturesDirectory).filter((name) => pattern.test(name))
}

const FIXTURE_PATTERN = /^(?<family>sim-grid-B-|d)(?<size>\d+)\.tsp$/

export type TspFixtureFamily = 'sim-grid-B' | 'd'

export interface TspFixture {
  readonly fileName: string
  readonly family: TspFixtureFamily
  readonly sourceName: string
  readonly dimension: number
  load(): TspInstance
}

export function loadTspFixtures(): readonly TspFixture[] {
  return fixtureNames(FIXTURE_PATTERN)
    .map((fileName): TspFixture => {
      const groups = FIXTURE_PATTERN.exec(fileName)?.groups

      if (groups === undefined) {
        throw new Error(`Fixture name ${fileName} does not match a vendored source pattern`)
      }

      const family: TspFixtureFamily = groups.family === 'd' ? 'd' : 'sim-grid-B'
      const dimension = Number(groups.size)

      return {
        fileName,
        family,
        sourceName: family === 'd' ? `d${dimension}` : `sim-grid-B-${dimension}`,
        dimension,
        load: () => parseTspInstance(readFixture(`${fixturesDirectory}${fileName}`)),
      }
    })
    .toSorted((left, right) => left.dimension - right.dimension || left.fileName.localeCompare(right.fileName))
}

export function listFixtureFiles(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

export function fixtureSha256(fileName: string): string {
  return createHash('sha256')
    .update(readFixture(`${fixturesDirectory}${fileName}`))
    .digest('hex')
}
