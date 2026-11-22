import { InvalidInputError } from 'knotkit/errors'

export const E_GRAPH_INVALID_INPUT_ERROR_CODES = ['FOREIGN_CLASS', 'INVALID_COST', 'COST_OVERFLOW'] as const
export type EGraphInvalidInputErrorCode = (typeof E_GRAPH_INVALID_INPUT_ERROR_CODES)[number]
export type EGraphErrorCode = EGraphInvalidInputErrorCode
export const E_GRAPH_ERROR_CODES: readonly EGraphErrorCode[] = [...E_GRAPH_INVALID_INPUT_ERROR_CODES]

export class EGraphInvalidInputError extends InvalidInputError<EGraphInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/e-graph' as const
}
