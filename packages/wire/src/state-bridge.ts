import { WireInvalidInputError } from './errors'

/**
 * The key a structure's private state is attached under.
 *
 * The global symbol registry, not a module-scoped `Symbol()`, is what makes the
 * bridge survive two copies of the same package loaded into one realm — a
 * hoisting mismatch, or a bundler that duplicated the package. `Symbol.for`
 * resolves to the same symbol value in every copy, matching this tree's rule of
 * dispatching on a serializable discriminant rather than on identity that does
 * not survive duplicate bundle copies.
 */
const BRIDGE_KEY = /^@knotkit\/[a-z0-9-]+\/[a-z0-9-]+@[0-9]+$/

/**
 * The bridge a package's factories and serializers share to reach state that
 * has no place in the public interface, without widening that interface and
 * without `instanceof`-style dispatch.
 */
export interface StateBridge<State> {
  /**
   * Attach `state` to `structure` as a non-enumerable own property, so
   * `Object.keys`, `for...in`, `JSON.stringify`, and spread copies never
   * observe it.
   *
   * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when `structure`
   * is not an extensible object, or when a state is already attached.
   */
  readonly attach: (structure: object, state: State) => void
  /**
   * Return the state attached to `structure`, or `undefined` when it carries
   * none. Structural: a structure produced by another copy of the package is
   * readable here, and a foreign object is simply `undefined`, which the
   * caller maps to its own `FOREIGN_STRUCTURE` code.
   *
   * Reads the own data property only. An inherited descriptor is not state,
   * and an accessor is neither read nor invoked, so an object cannot run
   * caller-supplied code through a getter. A `Proxy` can still observe the
   * descriptor read itself; the bridge narrows what an ordinary object can do,
   * not what a hostile proxy can intercept.
   */
  readonly stateOf: (structure: unknown) => State | undefined
}

/**
 * Create the {@link StateBridge} for one package, keyed by the string in its
 * `Symbol.for` key.
 *
 * A package owns exactly one bridge. Its key is part of no wire format: it
 * identifies the attached state within a realm, and nothing persists it.
 *
 * @param key - A `@knotkit/<package>/<name>@<version>` key. The version suffix
 * allows a later release to move its state shape without reading state attached
 * by an older copy loaded beside it.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when `key` does not
 * match that shape.
 */
export function stateBridge<State>(key: string): StateBridge<State> {
  if (!BRIDGE_KEY.test(key)) {
    throw new WireInvalidInputError(
      'INVALID_ARGUMENT',
      'A state-bridge key must read @knotkit/<package>/<name>@<version>',
    )
  }

  const symbol = Symbol.for(key)

  return {
    attach(structure, state) {
      if (Object.getOwnPropertyDescriptor(structure, symbol) !== undefined) {
        throw new WireInvalidInputError('INVALID_ARGUMENT', 'A structure already carries state under this bridge')
      }

      try {
        Object.defineProperty(structure, symbol, { value: state, enumerable: false })
      } catch {
        throw new WireInvalidInputError('INVALID_ARGUMENT', 'A structure must be an extensible object to carry state')
      }
    },
    stateOf(structure) {
      if (structure === null || typeof structure !== 'object') {
        return undefined
      }

      const descriptor = Object.getOwnPropertyDescriptor(structure, symbol)

      if (descriptor === undefined || !Object.hasOwn(descriptor, 'value')) {
        return undefined
      }

      return descriptor.value as State
    },
  }
}
