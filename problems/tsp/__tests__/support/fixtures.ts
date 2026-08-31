import { type TspInstance, parseTspInstance } from 'src'

const fixturesDirectory = Bun.fileURLToPath(new URL('../../fixtures/', import.meta.url))
const textDecoder = new TextDecoder()

function readFixture(path: string): string {
  const result = Bun.spawnSync({ cmd: ['cat', path], stdout: 'pipe', stderr: 'pipe' })
  if (result.exitCode !== 0) throw new Error(textDecoder.decode(result.stderr))
  return textDecoder.decode(result.stdout)
}

function fixtureNames(pattern: RegExp): string[] {
  return Array.from(new Bun.Glob('*').scanSync({ cwd: fixturesDirectory })).filter((name) => pattern.test(name))
}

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

/** List every file copied into the fixtures directory. */
export function listFixtureFiles(): readonly string[] {
  return Array.from(new Bun.Glob('*').scanSync({ cwd: fixturesDirectory })).toSorted()
}

/** Return the SHA-256 digest of one vendored file. */
export function fixtureSha256(fileName: string): string {
  const digest = new Bun.SHA256()
  digest.update(readFixture(`${fixturesDirectory}${fileName}`))
  return digest.digest('hex')
}
