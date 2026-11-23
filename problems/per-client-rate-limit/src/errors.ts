import { InvalidInputError } from 'knotkit/errors'

export const PER_CLIENT_RATE_LIMIT_INVALID_INPUT_ERROR_CODES = ['INVALID_PARAMETERS'] as const
export type PerClientRateLimitErrorCode = (typeof PER_CLIENT_RATE_LIMIT_INVALID_INPUT_ERROR_CODES)[number]
export const PER_CLIENT_RATE_LIMIT_ERROR_CODES: readonly PerClientRateLimitErrorCode[] = [
  ...PER_CLIENT_RATE_LIMIT_INVALID_INPUT_ERROR_CODES,
]

export class PerClientRateLimitInvalidInputError extends InvalidInputError<PerClientRateLimitErrorCode> {
  readonly moduleName = '@knotkit/problem-per-client-rate-limit' as const
}
