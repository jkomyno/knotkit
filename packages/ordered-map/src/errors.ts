import { InvalidInputError } from '@knotkit/errors'

export const ORDERED_MAP_INVALID_INPUT_ERROR_CODES = [
  'INVALID_INDEX',
  'INVALID_SOURCE_VALUE',
  'MODIFIED_DURING_ITERATION',
] as const
export const ORDERED_MAP_ERROR_CODES: typeof ORDERED_MAP_INVALID_INPUT_ERROR_CODES =
  ORDERED_MAP_INVALID_INPUT_ERROR_CODES
export type OrderedMapInvalidInputErrorCode = (typeof ORDERED_MAP_INVALID_INPUT_ERROR_CODES)[number]
export type OrderedMapErrorCode = OrderedMapInvalidInputErrorCode

/** A positional read, random draw or iterator step broke the map's contract. */
export class OrderedMapInvalidInputError extends InvalidInputError<OrderedMapInvalidInputErrorCode> {
  readonly packageName = '@knotkit/ordered-map' as const
}
