import { ScalarSketchInvalidInputError } from '../errors'
import type { SketchCompatibilityIdentity, SketchKind } from './compatibility'

const INTERNAL_STATE_KEY = Symbol.for('@knotkit/scalar-sketch/internal-state@1')

export interface InternalSketchState<Kind extends SketchKind, Data> {
  readonly family: Kind
  readonly identity: SketchCompatibilityIdentity<Kind>
  readonly data: Data
}

/** Attach family-tagged private state without exposing it through ordinary object enumeration. */
export function attachInternalState<Kind extends SketchKind, Data>(
  structure: object,
  state: InternalSketchState<Kind, Data>,
): void {
  Object.defineProperty(structure, INTERNAL_STATE_KEY, {
    value: state,
    enumerable: false,
  })
}

/**
 * Read private family state through the duplicate-copy-safe package-global key.
 *
 * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE` when the
 * key is missing, or `WRONG_FAMILY` when a different sketch family owns it.
 */
export function readInternalState<Kind extends SketchKind, Data = unknown>(
  structure: unknown,
  expectedFamily: Kind,
): InternalSketchState<Kind, Data> {
  if (structure === null || typeof structure !== 'object') {
    throw new ScalarSketchInvalidInputError(
      'FOREIGN_STRUCTURE',
      'No internal state is registered for this value by @knotkit/scalar-sketch',
    )
  }

  const stateDescriptor = Object.getOwnPropertyDescriptor(structure, INTERNAL_STATE_KEY)
  if (stateDescriptor === undefined || !Object.hasOwn(stateDescriptor, 'value')) {
    throw new ScalarSketchInvalidInputError(
      'FOREIGN_STRUCTURE',
      'No internal state is registered for this value by @knotkit/scalar-sketch',
    )
  }

  const state = stateDescriptor.value
  if (state === null || typeof state !== 'object') {
    throw new ScalarSketchInvalidInputError('WRONG_FAMILY', 'Registered scalar-sketch state has no family tag')
  }

  const familyDescriptor = Object.getOwnPropertyDescriptor(state, 'family')
  if (familyDescriptor === undefined || !Object.hasOwn(familyDescriptor, 'value')) {
    throw new ScalarSketchInvalidInputError('WRONG_FAMILY', 'Registered scalar-sketch state has no family tag')
  }

  if (familyDescriptor.value !== expectedFamily) {
    throw new ScalarSketchInvalidInputError(
      'WRONG_FAMILY',
      `Expected ${expectedFamily} state but received a different scalar-sketch family`,
    )
  }

  return state as InternalSketchState<Kind, Data>
}
