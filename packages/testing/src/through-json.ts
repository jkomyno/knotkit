import { TestingInvalidInputError } from './errors'

/**
 * Send a value through `JSON.stringify` and `JSON.parse`, the way a caller
 * persisting to a JSON column, a message body, or a fixture file would.
 *
 * A serialized projection that survives only in memory has not been tested as a
 * projection: the interesting failures are the ones a text round trip
 * introduces, such as `-0` becoming `0`, a `Uint8Array` becoming an object with
 * numeric keys, and `undefined` fields vanishing from an object while turning
 * into `null` inside an array. This helper makes that trip one call.
 *
 * The type parameter keeps the caller's projection type at the call site rather
 * than widening to `unknown`, because the assertions that follow are the check.
 * Values `JSON` cannot represent are dropped or coerced by the platform, by
 * design; a value it cannot serialize at all is reported as
 * {@link TestingInvalidInputError} rather than as a platform `TypeError`.
 *
 * @param value - The projection to round-trip.
 *
 * @throws {TestingInvalidInputError} With `NOT_JSON` when the value cannot be
 * serialized, as with a circular reference or a throwing `toJSON`.
 */
export function throughJson<Projection>(value: Projection): Projection {
  try {
    return JSON.parse(JSON.stringify(value)) as Projection
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown failure'

    throw new TestingInvalidInputError('NOT_JSON', `The projection is not JSON-serializable: ${reason}`)
  }
}
