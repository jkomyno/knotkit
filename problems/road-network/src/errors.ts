import { InvalidInputError, ParseError } from 'knotkit/errors'

/** Codes carried specifically by {@link RoadNetworkInvalidInputError}. */
export const ROAD_NETWORK_INVALID_INPUT_ERROR_CODES = ['INVALID_VERTEX', 'PARALLEL_EDGE', 'INVALID_STOPS'] as const

/** Codes carried specifically by {@link RoadNetworkParseError}. */
export const ROAD_NETWORK_PARSE_ERROR_CODES = ['PARSE_ERROR', 'NEGATIVE_WEIGHT'] as const

/** A machine-readable invalid-input code emitted by `@knotkit/problem-road-network`. */
export type RoadNetworkInvalidInputErrorCode = (typeof ROAD_NETWORK_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/problem-road-network`. */
export type RoadNetworkParseErrorCode = (typeof ROAD_NETWORK_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/problem-road-network`. */
export type RoadNetworkErrorCode = RoadNetworkInvalidInputErrorCode | RoadNetworkParseErrorCode

/** Every code emitted by `@knotkit/problem-road-network`, in stable category order. */
export const ROAD_NETWORK_ERROR_CODES: readonly RoadNetworkErrorCode[] = [
  ...new Set([...ROAD_NETWORK_INVALID_INPUT_ERROR_CODES, ...ROAD_NETWORK_PARSE_ERROR_CODES]),
]

/**
 * Thrown when DIMACS `.gr` text is malformed, or when it describes a problem
 * this package cannot compute over.
 *
 * `PARSE_ERROR` covers a missing or repeated header, an `a` line that is not
 * three integers, an endpoint outside `1..n`, a self-loop, a short or long
 * edge list, and a header whose edge count the text cannot hold.
 * `NEGATIVE_WEIGHT` covers a negative edge weight: valid in the DIMACS
 * format, and outside this problem's contract because every search here is
 * Dijkstra.
 */
export class RoadNetworkParseError extends ParseError<RoadNetworkParseErrorCode> {
  readonly moduleName = '@knotkit/problem-road-network' as const
}

/**
 * Thrown when a query names a vertex outside the network, or when a layout
 * would hold fewer edges than the network carries.
 *
 * `INVALID_VERTEX`: the problem's own queries read `network.vertexCount`, so
 * this guards the callers that take a vertex from somewhere else, which is
 * every caller of the baseline in `src/baseline-dijkstra.ts`.
 *
 * `PARALLEL_EDGE`: a layout with `holdsParallelEdges` false keeps one edge per
 * ordered pair, so {@link buildRoadGraph} reports a network whose repeated
 * pair it would merge instead of returning a graph with a road missing.
 *
 * `INVALID_STOPS`: a multi-goal query contains a repeated stop or is outside
 * the supported stop count.
 */
export class RoadNetworkInvalidInputError extends InvalidInputError<RoadNetworkInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-road-network' as const
}
