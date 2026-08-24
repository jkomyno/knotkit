import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type TspInstance, parseTspInstance } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))
const FIXTURE_PATTERN = /^sim-grid-B-(\d{3})\.tsp$/

/** One lazily parsed synthetic fixture copied from the pinned source revision. */
export interface TspFixture {
  readonly fileName: string
  readonly dimension: number
  load(): TspInstance
}

/** Discover every synthetic fixture and order it by declared filename dimension. */
export function loadTspFixtures(): readonly TspFixture[] {
  return readdirSync(fixturesDirectory)
    .filter((fileName) => FIXTURE_PATTERN.test(fileName))
    .map((fileName): TspFixture => {
      const match = FIXTURE_PATTERN.exec(fileName)

      if (match === null) {
        throw new Error(`Fixture name ${fileName} does not match the synthetic source pattern`)
      }

      const dimension = Number(match[1])

      return {
        fileName,
        dimension,
        load: () => parseTspInstance(readFileSync(`${fixturesDirectory}${fileName}`, 'utf8')),
      }
    })
    .toSorted((left, right) => left.dimension - right.dimension)
}

/** List every vendored file, including the source license. */
export function listFixtureFiles(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

/** Return the SHA-256 digest of one vendored file. */
export function fixtureSha256(fileName: string): string {
  return createHash('sha256')
    .update(readFileSync(`${fixturesDirectory}${fileName}`))
    .digest('hex')
}
