import { TestingInvalidInputError } from './errors'

/**
 * Run `probe` and return whatever it threw.
 *
 * The reason this exists is a workaround with a body count: assertions on a
 * thrown error's shape cannot run inside the `try`/`catch` that caught it,
 * because a test runner sees an assertion inside `catch` as conditional and its
 * lint rules reject it. Capturing the error first and asserting after keeps
 * every assertion unconditional.
 *
 * @param probe - The call expected to throw.
 *
 * @throws {TestingInvalidInputError} With `NOT_THROWN` when `probe` returns, so
 * a missing throw fails as a harness error rather than as an undefined
 * assertion target.
 */
export function captureError(probe: () => unknown): unknown {
  try {
    // The probe's return value is deliberately discarded: a probe that returns
    // instead of throwing is the failure this helper exists to report.
    probe()
  } catch (error) {
    return error
  }

  throw new TestingInvalidInputError('NOT_THROWN', 'Expected the probe to throw, but it returned')
}
