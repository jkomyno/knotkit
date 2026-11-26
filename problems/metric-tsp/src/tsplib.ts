import { type DistanceKind, type MetricTspPoint } from './distance'
import { MetricTspParseError } from './errors'
import type { MetricTspInstanceInput } from './instance'

/**
 * The TSPLIB `EDGE_WEIGHT_TYPE` values this package decodes, mapped to the
 * distance rule each one names.
 *
 * The keys are the file-format spellings, which is the only place they appear:
 * an instance names its rule with a {@link DistanceKind}, and the parser is the
 * single boundary that translates one to the other.
 */
const EDGE_WEIGHT_KINDS: Readonly<Record<string, DistanceKind>> = Object.freeze({
  EUC_2D: 'euclidean',
  GEO: 'geographic',
})

/**
 * The headers this decoder reads. Each may appear once: a second
 * `EDGE_WEIGHT_TYPE` would silently change every distance, and a second
 * `DIMENSION` or `NAME` leaves no single answer to report. Headers outside this
 * set, such as `COMMENT`, are ignored and may repeat.
 */
const READ_HEADERS: ReadonlySet<string> = new Set(['NAME', 'DIMENSION', 'EDGE_WEIGHT_TYPE'])

function parseError(message: string): MetricTspParseError {
  return new MetricTspParseError('PARSE_ERROR', message)
}

/**
 * Decode the TSPLIB subset the vendored fixtures use: a `NAME`, a `DIMENSION`,
 * an `EDGE_WEIGHT_TYPE` of `EUC_2D` or `GEO`, and one `NODE_COORD_SECTION` of
 * `id x y` rows.
 *
 * Header keys are case-insensitive and may be written `NAME : d493` or
 * `NAME: d493`; the fixtures use both. Each of the three headers it reads, and
 * the `NODE_COORD_SECTION` marker, may appear once. Vertex ids must be exactly
 * `1 … DIMENSION`, each once, and row order does not matter, so a file may list
 * its cities in any order. Sections this package does not read, such as
 * `DISPLAY_DATA_TYPE`, are ignored. A `DISPLAY_DATA_SECTION` is rejected
 * because its rows are not coordinates and decoding them silently would place
 * vertices at meaningless positions.
 *
 * The result is the measurement half of an instance. Pass it to
 * {@link metricTspInstance} with a layout to get a solvable instance.
 *
 * Runs in `O(n)` time and allocates `O(n)` storage.
 *
 * @throws {MetricTspParseError} With code `PARSE_ERROR` for a missing,
 * malformed, or repeated header, a second `NODE_COORD_SECTION`, an unsupported
 * `EDGE_WEIGHT_TYPE`, a `DIMENSION` that disagrees with the coordinate rows, a
 * duplicated or out-of-range id, or a coordinate row that is not three tokens
 * with finite coordinates.
 */
export function parseTsplib(text: string): MetricTspInstanceInput {
  const header = new Map<string, string>()
  const ids: number[] = []
  const coordinates: MetricTspPoint[] = []

  let inCoordinateSection = false
  let lineNumber = 0

  for (const raw of text.split(/\r?\n/)) {
    lineNumber += 1

    const line = raw.trim()

    if (line.length === 0) {
      continue
    }

    if (line === 'EOF') {
      break
    }

    if (line === 'NODE_COORD_SECTION') {
      if (inCoordinateSection) {
        throw parseError(`Line ${lineNumber} opens a second NODE_COORD_SECTION`)
      }

      inCoordinateSection = true
      continue
    }

    if (inCoordinateSection) {
      const tokens = line.split(/\s+/)

      if (tokens.length !== 3) {
        throw parseError(`Line ${lineNumber} is not an "id x y" coordinate row: ${JSON.stringify(line)}`)
      }

      const id = Number(tokens[0])
      const x = Number(tokens[1])
      const y = Number(tokens[2])

      if (!Number.isSafeInteger(id)) {
        throw parseError(`Line ${lineNumber} has the vertex id ${JSON.stringify(tokens[0])}, which is not an integer`)
      }

      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw parseError(`Line ${lineNumber} has coordinates that are not finite numbers: ${JSON.stringify(line)}`)
      }

      ids.push(id)
      coordinates.push({ x, y })
      continue
    }

    const separator = line.indexOf(':')

    if (separator <= 0) {
      throw parseError(`Line ${lineNumber} is neither a header nor a coordinate row: ${JSON.stringify(line)}`)
    }

    const key = line.slice(0, separator).trim().toUpperCase()

    if (READ_HEADERS.has(key) && header.has(key)) {
      throw parseError(`Line ${lineNumber} repeats the ${key} header`)
    }

    header.set(key, line.slice(separator + 1).trim())
  }

  const name = header.get('NAME')

  if (name === undefined || name.length === 0) {
    throw parseError('Expected a NAME header')
  }

  const dimension = Number(header.get('DIMENSION'))
  const vertexCount = coordinates.length

  if (!Number.isSafeInteger(dimension) || dimension < 1) {
    throw parseError('Expected a DIMENSION header holding a positive integer')
  }

  if (dimension !== vertexCount) {
    throw parseError(`DIMENSION is ${dimension}, but the coordinate section holds ${vertexCount} rows`)
  }

  const edgeWeightType = header.get('EDGE_WEIGHT_TYPE')
  const distanceKind =
    edgeWeightType !== undefined && Object.hasOwn(EDGE_WEIGHT_KINDS, edgeWeightType)
      ? EDGE_WEIGHT_KINDS[edgeWeightType]
      : undefined

  if (distanceKind === undefined) {
    throw parseError(
      `Expected an EDGE_WEIGHT_TYPE of ${Object.keys(EDGE_WEIGHT_KINDS).join(' or ')}, found ${String(edgeWeightType)}`,
    )
  }

  const rowOf = new Int32Array(vertexCount)
  const seen = new Uint8Array(vertexCount)

  for (let index = 0; index < vertexCount; index += 1) {
    const id = ids[index]

    if (id < 1 || id > vertexCount) {
      throw parseError(`Vertex id ${id} is outside the dense range 1…${vertexCount}`)
    }

    if (seen[id - 1] === 1) {
      throw parseError(`Vertex id ${id} appears more than once`)
    }

    seen[id - 1] = 1
    rowOf[id - 1] = index
  }

  return { name, distanceKind, points: Array.from(rowOf, (row) => coordinates[row]) }
}
