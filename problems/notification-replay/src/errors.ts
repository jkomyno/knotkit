import { InvalidInputError } from 'knotkit/errors'

export const NOTIFICATION_REPLAY_INVALID_INPUT_ERROR_CODES = [
  'INVALID_RANGE_COUNT',
  'INCOMPATIBLE_SUMMARIES',
  'INVALID_CAP',
] as const

export type NotificationReplayInvalidInputErrorCode = (typeof NOTIFICATION_REPLAY_INVALID_INPUT_ERROR_CODES)[number]
export type NotificationReplayErrorCode = NotificationReplayInvalidInputErrorCode

export const NOTIFICATION_REPLAY_ERROR_CODES: readonly NotificationReplayErrorCode[] = [
  ...NOTIFICATION_REPLAY_INVALID_INPUT_ERROR_CODES,
]

export class NotificationReplayInvalidInputError extends InvalidInputError<NotificationReplayInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-notification-replay' as const
}
