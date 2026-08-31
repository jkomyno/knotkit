import { type Graph, parseGraph } from 'src'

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

/**
 * One vendored graph and its recorded minimum cut size.
 *
 * `load()` parses on demand rather than at discovery time, matching the
 * `problem-mst` fixture shape so the two conformance suites read the same
 * way. The dataset here is small enough to hold resident, but parsing at
 * discovery would still charge every test file for graphs it never uses.
 */
export interface Fixture {
  /** Base name of the input file, e.g. `input_random_1_6.txt`. */
  readonly name: string
  /** Upstream index of the graph within the dataset, `1..40`. */
  readonly index: number
  /** Vertex count, taken from the file name and confirmed by the parsed adjacency list. */
  readonly vertexCount: number
  /** The cut size recorded in the paired `output_random_*.txt` file. */
  readonly expectedCut: number
  /** Parse the graph. Allocates fresh arrays on every call. */
  load(): Graph
}

const INPUT_PATTERN = /^input_random_(\d+)_(\d+)\.txt$/

/**
 * Discover every vendored fixture by scanning the directory, rather than
 * hardcoding 40 names: a fixture added, renamed, or lost shows up as a count
 * change in the suite instead of silently narrowing coverage.
 *
 * Sorted by vertex count then upstream index, so a sweep runs small graphs
 * first and a failure surfaces on the cheapest reproducer available.
 */
export function loadFixtures(): readonly Fixture[] {
  const names = fixtureNames(INPUT_PATTERN)

  const fixtures = names.map((name): Fixture => {
    const match = INPUT_PATTERN.exec(name)

    if (match === null) {
      throw new Error(`Fixture name ${name} does not match the upstream input pattern`)
    }

    // Within `fixtures/` both halves share one index format, so the expected
    // cut's path is a straight prefix substitution.
    const expectedText = readFixture(`${fixturesDirectory}output${name.slice('input'.length)}`)
    const expectedCut = Number(expectedText.trim())

    if (!Number.isInteger(expectedCut)) {
      throw new Error(`Expected cut for ${name} is not an integer: ${JSON.stringify(expectedText)}`)
    }

    return {
      name,
      index: Number(match[1]),
      vertexCount: Number(match[2]),
      expectedCut,
      load: () => parseGraph(readFixture(`${fixturesDirectory}${name}`)),
    }
  })

  return fixtures.toSorted((left, right) => left.vertexCount - right.vertexCount || left.index - right.index)
}

/** Count the `output_random_*.txt` files on disk, so a missing half fails loudly. */
export function countExpectedCutFiles(): number {
  return fixtureNames(/^output_random_\d+_\d+\.txt$/).length
}

/** SHA-256 hex digest of one file in `fixtures/`, for pinning upstream bytes. */
export function fixtureSha256(name: string): string {
  const digest = new Bun.SHA256()
  digest.update(readFixture(`${fixturesDirectory}${name}`))
  return digest.digest('hex')
}
