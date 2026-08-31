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
 * One vendored graph and its recorded exact minimum-spanning-tree weight.
 *
 * `load()` parses on demand rather than at discovery time. The fixture set is
 * roughly 23 MB of text and expands further into typed arrays, so holding all
 * 68 graphs resident at once would dominate the memory profile of both the
 * conformance sweep and the benchmark process.
 */
export interface Fixture {
  /** Base name of the input file, e.g. `input_random_1_10.txt`. */
  readonly name: string
  /** Upstream index of the graph within the dataset. */
  readonly index: number
  /** Vertex count, taken from the file name and confirmed by the parsed header. */
  readonly vertexCount: number
  /** The exact total weight recorded in the paired `output_random_*.txt` file. */
  readonly expectedWeight: number
  /** Parse the graph. Allocates fresh arrays on every call. */
  load(): Graph
}

const INPUT_PATTERN = /^input_random_(\d+)_(\d+)\.txt$/

/**
 * Discover every vendored fixture by scanning the directory, rather than
 * hardcoding 68 names: a fixture added, renamed, or lost shows up as a count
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
    // weight's path is a straight prefix substitution.
    const expectedText = readFixture(`${fixturesDirectory}output${name.slice('input'.length)}`)
    const expectedWeight = Number(expectedText.trim())

    if (!Number.isInteger(expectedWeight)) {
      throw new Error(`Expected weight for ${name} is not an integer: ${JSON.stringify(expectedText)}`)
    }

    return {
      name,
      index: Number(match[1]),
      vertexCount: Number(match[2]),
      expectedWeight,
      load: () => parseGraph(readFixture(`${fixturesDirectory}${name}`)),
    }
  })

  return fixtures.toSorted((left, right) => left.vertexCount - right.vertexCount || left.index - right.index)
}

/** Count the `output_random_*.txt` files on disk, so a missing half fails loudly. */
export function countExpectedWeightFiles(): number {
  return fixtureNames(/^output_random_\d+_\d+\.txt$/).length
}

/**
 * Vertex-count ceiling above which the naive `O(m · n)` reference is left out.
 * The skip is reported by name in the suite rather than applied silently.
 */
export const NAIVE_VERTEX_LIMIT = 2_000
