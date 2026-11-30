import { TestingInvalidInputError } from './errors'

/**
 * Replace `globalThis[name]` with `value` and return the function that puts
 * the original back, so a test can simulate a runtime without a capability,
 * such as one where `typeof SharedArrayBuffer === 'undefined'`, or with a
 * substitute, such as a typed array whose allocation fails.
 *
 * The original property descriptor is restored as it was, and a global that did
 * not exist before is deleted again. Restoring twice is harmless.
 *
 * @example
 * ```ts
 * import { replaceGlobal } from 'knotkit/testing'
 *
 * let restore: (() => void) | undefined
 *
 * afterEach(() => restore?.())
 *
 * it('refuses unstable-buffer without SharedArrayBuffer', () => {
 *   restore = replaceGlobal('SharedArrayBuffer', undefined)
 * })
 * ```
 *
 * @throws {TestingInvalidInputError} With `NON_CONFIGURABLE_GLOBAL` when the
 * global cannot be redefined, so neither the replacement nor the restore could
 * take effect.
 */
export function replaceGlobal(name: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)

  if (original !== undefined && original.configurable !== true) {
    throw new TestingInvalidInputError(
      'NON_CONFIGURABLE_GLOBAL',
      `replaceGlobal expects a configurable global; globalThis.${name} is not configurable, so it can be neither replaced nor restored`,
    )
  }

  Object.defineProperty(globalThis, name, {
    configurable: true,
    enumerable: original?.enumerable ?? false,
    writable: true,
    value,
  })

  return () => {
    if (original === undefined) {
      delete (globalThis as Record<string, unknown>)[name]
    } else {
      Object.defineProperty(globalThis, name, original)
    }
  }
}
