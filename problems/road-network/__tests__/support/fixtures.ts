import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { type RoadNetwork, parseRoadNetwork } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

interface NetworkSource {
  readonly fileName: string
  readonly hasParallelEdges: boolean
}

const SOURCES: readonly NetworkSource[] = [
  { fileName: 'rome99.gr', hasParallelEdges: true },
  { fileName: 'USA-road-d.NY.gr.gz', hasParallelEdges: true },
]

export interface RoadNetworkFixture {
  readonly fileName: string
  readonly hasParallelEdges: boolean
  readonly load: () => RoadNetwork
}

interface ParsedFixture {
  readonly network: RoadNetwork
  readonly decompressedBytes: number
}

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
  const decompressed = fileName.endsWith('.gz') ? gunzipSync(bytes) : bytes
  const entry: ParsedFixture = Object.freeze({
    network: parseRoadNetwork(utf8.decode(decompressed)),
    decompressedBytes: decompressed.length,
  })
  parsed.set(fileName, entry)
  return entry
}

export function loadFixtures(): readonly RoadNetworkFixture[] {
  return SOURCES.map((source): RoadNetworkFixture => ({
    fileName: source.fileName,
    hasParallelEdges: source.hasParallelEdges,
    load: () => parsedFixture(source.fileName).network,
  }))
}

export function fixtureNamed(fileName: string): RoadNetworkFixture {
  const fixture = loadFixtures().find((candidate) => candidate.fileName === fileName)

  if (fixture === undefined) {
    throw new Error(`No vendored fixture is named ${fileName}`)
  }

  return fixture
}

export function listFixtureFiles(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

export function fixtureByteLength(fileName: string): number {
  return fileBytes(fileName).length
}

export function decompressedByteLength(fileName: string): number {
  return parsedFixture(fileName).decompressedBytes
}

export function fixtureSha256(fileName: string): string {
  return createHash('sha256').update(fileBytes(fileName)).digest('hex')
}
