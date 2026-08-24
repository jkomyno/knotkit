import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type TspInstance, parseTspInstance } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

// Both vendored families encode their city count in the file name: the synthetic `sim-grid-B-NNN`
// instances zero-pad it, and the TSPLIB `dNNN` drilling instances do not.
const FIXTURE_PATTERN = /^(?<family>sim-grid-B-|d)(?<size>\d+)\.tsp$/

/** The vendored instance families, distinguished by origin rather than by size. */
export type TspFixtureFamily = 'sim-grid-B' | 'd'

/** One lazily parsed fixture copied from the pinned source revision. */
export interface TspFixture {
  readonly fileName: string
  readonly family: TspFixtureFamily
  /** The `NAME` header the file declares, which drops the synthetic family's zero padding. */
  readonly sourceName: string
  readonly dimension: number
  load(): TspInstance
}

/** Discover every vendored fixture and order it by declared filename dimension. */
export function loadTspFixtures(): readonly TspFixture[] {
  return readdirSync(fixturesDirectory)
    .filter((fileName) => FIXTURE_PATTERN.test(fileName))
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
        load: () => parseTspInstance(readFileSync(`${fixturesDirectory}${fileName}`, 'utf8')),
      }
    })
    .toSorted((left, right) => left.dimension - right.dimension || left.fileName.localeCompare(right.fileName))
}

/** List every vendored file, including the source licenses. */
export function listFixtureFiles(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

/** Return the SHA-256 digest of one vendored file. */
export function fixtureSha256(fileName: string): string {
  return createHash('sha256')
    .update(readFileSync(`${fixturesDirectory}${fileName}`))
    .digest('hex')
}
