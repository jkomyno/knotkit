import { KeyEncodingParseError } from '../../../src'

export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: unknown }

/** Run `probe` and capture either its result or what it threw, so a property asserts once, unconditionally. */
export function attempt<T>(probe: () => T): Outcome<T> {
  try {
    return { ok: true, value: probe() }
  } catch (error) {
    return { ok: false, error }
  }
}

/** Whether a decode either failed with this module's parse error or produced a value `accepts` holds for. */
export function rejectsOrAccepts<T>(outcome: Outcome<T>, accepts: (value: T) => boolean): boolean {
  return outcome.ok ? accepts(outcome.value) : outcome.error instanceof KeyEncodingParseError
}
