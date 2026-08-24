import { assertInstanceName, assertPoint, assertTspInstance, MAX_DIMENSION, parseFailure } from './internal/validation'

/** One point in a Euclidean two-dimensional instance. */
export interface Point {
  readonly x: number
  readonly y: number
}

/** An immutable Euclidean TSPLIB instance using dense zero-based city indices. */
export interface TspInstance {
  readonly kind: 'tsp-euc-2d'
  readonly name: string
  readonly points: readonly Point[]
}

/**
 * Construct an immutable Euclidean instance from finite points.
 *
 * The point records and containing array are copied and frozen. Equal coordinates remain distinct cities.
 *
 * @throws {TspInvalidInputError} With code `INVALID_INSTANCE` for an invalid name or point, or `TOO_FEW_POINTS`
 * when fewer than three points are supplied.
 */
export function tspInstance(name: string, points: readonly Point[]): TspInstance {
  assertInstanceName(name)

  if (!Array.isArray(points)) {
    assertTspInstance({ kind: 'tsp-euc-2d', name, points })
  }

  if (points.length < 3) {
    assertTspInstance({ kind: 'tsp-euc-2d', name, points })
  }

  const copiedPoints = points.map((point, index): Point => {
    assertPoint(point, index)
    return Object.freeze({ x: point.x, y: point.y })
  })

  return Object.freeze({ kind: 'tsp-euc-2d', name, points: Object.freeze(copiedPoints) })
}

const REQUIRED_HEADERS = ['NAME', 'TYPE', 'DIMENSION', 'EDGE_WEIGHT_TYPE'] as const
type RequiredHeader = (typeof REQUIRED_HEADERS)[number]

function isRequiredHeader(value: string): value is RequiredHeader {
  return REQUIRED_HEADERS.some((header) => header === value)
}

/**
 * Parse a TSPLIB coordinate document with `TYPE: TSP` and `EDGE_WEIGHT_TYPE: EUC_2D`.
 *
 * Header order is irrelevant. City labels must cover `1..DIMENSION` exactly once and are normalized to dense
 * zero-based array positions. `DIMENSION` must be a safe integer from 3 through 1,000,000.
 *
 * @throws {TspParseError} With code `PARSE_ERROR` when required headers or sections are missing, duplicated, or
 * unsupported, or when coordinate rows do not match the declared dimension.
 */
export function parseTspInstance(text: string): TspInstance {
  if (typeof text !== 'string') {
    return parseFailure('TSPLIB input must be a string')
  }

  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const headers = new Map<RequiredHeader, string>()
  let coordinateSection = -1

  for (const [lineIndex, rawLine] of lines.entries()) {
    const line = rawLine.trim()

    if (line.length === 0) {
      continue
    }

    if (line === 'NODE_COORD_SECTION') {
      coordinateSection = lineIndex + 1
      break
    }

    const separator = line.indexOf(':')

    if (separator === -1) {
      return parseFailure(`Expected a header or NODE_COORD_SECTION on line ${lineIndex + 1}`)
    }

    const key = line.slice(0, separator).trim()

    if (!isRequiredHeader(key)) {
      continue
    }

    if (headers.has(key)) {
      return parseFailure(`Header ${key} appears more than once`)
    }

    headers.set(key, line.slice(separator + 1).trim())
  }

  if (coordinateSection === -1) {
    return parseFailure('Missing NODE_COORD_SECTION')
  }

  for (const header of REQUIRED_HEADERS) {
    if (!headers.has(header)) {
      return parseFailure(`Missing ${header} header`)
    }
  }

  const name = headers.get('NAME')
  const type = headers.get('TYPE')
  const edgeWeightType = headers.get('EDGE_WEIGHT_TYPE')
  const dimensionText = headers.get('DIMENSION')

  if (name === undefined || name.length === 0) {
    return parseFailure('NAME must be non-empty')
  }

  if (type !== 'TSP') {
    return parseFailure(`TYPE must be TSP, found ${JSON.stringify(type)}`)
  }

  if (edgeWeightType !== 'EUC_2D') {
    return parseFailure(`EDGE_WEIGHT_TYPE must be EUC_2D, found ${JSON.stringify(edgeWeightType)}`)
  }

  const dimension = Number(dimensionText)

  if (!Number.isSafeInteger(dimension) || dimension < 3 || dimension > MAX_DIMENSION) {
    return parseFailure(
      `DIMENSION must be a safe integer from 3 through ${MAX_DIMENSION}, found ${JSON.stringify(dimensionText)}`,
    )
  }

  const points: Array<Point | undefined> = Array.from({ length: dimension })
  let sawEof = false

  for (let lineIndex = coordinateSection; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex].trim()

    if (line.length === 0) {
      continue
    }

    if (line === 'EOF') {
      sawEof = true

      if (lines.slice(lineIndex + 1).some((remaining) => remaining.trim().length > 0)) {
        return parseFailure(`Unexpected content after EOF on line ${lineIndex + 2}`)
      }

      break
    }

    const tokens = line.split(/\s+/)

    if (tokens.length !== 3) {
      return parseFailure(`Coordinate row ${lineIndex + 1} must contain a label, x, and y`)
    }

    const label = Number(tokens[0])
    const x = Number(tokens[1])
    const y = Number(tokens[2])

    if (!Number.isSafeInteger(label) || label < 1 || label > dimension) {
      return parseFailure(`Coordinate label on line ${lineIndex + 1} must be an integer from 1 through ${dimension}`)
    }

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return parseFailure(`Coordinates on line ${lineIndex + 1} must be finite numbers`)
    }

    if (points[label - 1] !== undefined) {
      return parseFailure(`Coordinate label ${label} appears more than once`)
    }

    points[label - 1] = { x, y }
  }

  if (!sawEof) {
    return parseFailure('Missing EOF marker')
  }

  const missingLabel = points.findIndex((point) => point === undefined)

  if (missingLabel !== -1) {
    return parseFailure(`Missing coordinate label ${missingLabel + 1}`)
  }

  return tspInstance(name, points as Point[])
}
