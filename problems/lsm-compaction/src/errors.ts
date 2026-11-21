import { InvalidInputError } from 'knotkit/errors'

export const LSM_COMPACTION_INVALID_INPUT_ERROR_CODES = ['INVALID_GEOMETRY'] as const
export type LsmCompactionInvalidInputErrorCode = (typeof LSM_COMPACTION_INVALID_INPUT_ERROR_CODES)[number]
export type LsmCompactionErrorCode = LsmCompactionInvalidInputErrorCode
export const LSM_COMPACTION_ERROR_CODES: readonly LsmCompactionErrorCode[] = [
  ...LSM_COMPACTION_INVALID_INPUT_ERROR_CODES,
]

export class LsmCompactionInvalidInputError extends InvalidInputError<LsmCompactionInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-lsm-compaction' as const
}
