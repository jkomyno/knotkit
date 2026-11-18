import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { type RoadNetwork, parseRoadNetwork } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

/** One vendored network file and the one fact about it that chooses its layouts. */
interface NetworkSource {
  /** File name inside `fixtures/`. */
  readonly fileName: string
  /** Whether the edge columns contain the same ordered pair more than once, which the inventory test proves. */
  readonly hasParallelEdges: boolean
}

/**
 * The two networks this problem vendors, largest second.
 *
 * A literal table rather than a directory scan: each row carries a fact that
 * belongs to one file, and the inventory test closes the loop by checking that
 * the directory holds exactly these files plus `PROVENANCE.md`. Counts and
 * weights are not repeated here; the inventory pins them against the parsed
 * network instead, so one file states each number once.
 */
const SOURCES: readonly NetworkSource[] = [
  { fileName: 'rome99.gr', hasParallelEdges: true },
  { fileName: 'USA-road-d.NY.gr.gz', hasParallelEdges: true },
]

/**
 * One vendored road network.
 *
 * `load()` parses on demand rather than at discovery time, matching the
 * sibling problems' fixture shape, and caches what it parsed. The cache earns
 * its place here and not in the siblings: New York is a 14 MB decompression
 * and 733 846 parsed edge lines, and one dataset file reads the same fixture
 * in more than one suite.
 */
export interface RoadNetworkFixture {
  /** Base name of the vendored file, e.g. `rome99.gr`. */
  readonly fileName: string
  /** Whether the edge columns contain the same ordered pair more than once. */
  readonly hasParallelEdges: boolean
  /** Parse the network, decompressing it first when it is vendored gzipped. */
  readonly load: () => RoadNetwork
}

/** One parsed fixture, and the byte length of the text it was parsed from. */
interface ParsedFixture {
  readonly network: RoadNetwork
  readonly decompressedBytes: number
}

/**
 * The parsed network and its decompressed byte length per file name, so a
 * second `load()` and the byte-length pin cost nothing. The text itself is not
 * kept: once parsed, New York's 14 MB of it is never read again.
 */
const parsed = new Map<string, ParsedFixture>()

const utf8 = new TextDecoder()

function fileBytes(fileName: string): Uint8Array {
  return readFileSync(`${fixturesDirectory}${fileName}`)
}

function parsedFixture(fileName: string): ParsedFixture {
  const cached = parsed.get(fileName)

  if (cached !== undefined) {
    return cached
  }

  const bytes = fileBytes(fileName)
  // Only the New York network ships compressed, which is how the challenge
  // published it. `problems/*` run on Bun and Node.js, so `node:zlib` is
  // available and the decompression stays out of `src/`.
  const decompressed = fileName.endsWith('.gz') ? gunzipSync(bytes) : bytes
  const entry: ParsedFixture = Object.freeze({
    network: parseRoadNetwork(utf8.decode(decompressed)),
    decompressedBytes: decompressed.length,
  })
  parsed.set(fileName, entry)
  return entry
}

/** Every vendored network, in ascending vertex count. */
export function loadFixtures(): readonly RoadNetworkFixture[] {
  return SOURCES.map(
    (source): RoadNetworkFixture => ({
      fileName: source.fileName,
      hasParallelEdges: source.hasParallelEdges,
      load: () => parsedFixture(source.fileName).network,
    }),
  )
}

/** The fixture named `fileName`, or a failure naming the file, so three suites can look one up the same way. */
export function fixtureNamed(fileName: string): RoadNetworkFixture {
  const fixture = loadFixtures().find((candidate) => candidate.fileName === fileName)

  if (fixture === undefined) {
    throw new Error(`No vendored fixture is named ${fileName}`)
  }

  return fixture
}

/** List every file in `fixtures/`, so a lost or extra file fails the inventory. */
export function listFixtureFiles(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

/** Byte length of one vendored file, as it sits on disk. */
export function fixtureByteLength(fileName: string): number {
  return fileBytes(fileName).length
}

/**
 * Byte length of one vendored file after decompression, equal to
 * {@link fixtureByteLength} when it is plain text. Recorded by the same
 * decompression that parses the file, so it loads the fixture when no suite
 * has yet.
 */
export function decompressedByteLength(fileName: string): number {
  return parsedFixture(fileName).decompressedBytes
}

/** SHA-256 hex digest of one vendored file's on-disk bytes. */
export function fixtureSha256(fileName: string): string {
  return createHash('sha256').update(fileBytes(fileName)).digest('hex')
}
