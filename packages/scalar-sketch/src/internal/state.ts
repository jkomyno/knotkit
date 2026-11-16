import { stateBridge } from '@knotkit/wire'

import { ScalarSketchInvalidInputError } from '../errors'
import type { SketchCompatibilityIdentity, SketchKind } from './compatibility'

/**
 * The one bridge a sketch attaches its family-tagged state through.
 *
 * `@knotkit/wire` owns the mechanism, so the packages that need private state
 * agree on the key shape and on the duplicate-copy behavior instead of each
 * re-deriving `Symbol.for` and its rationale. The state stays untyped at the
 * bridge because the family tag lives in the payload, not in the key: one
 * bridge serves all four families, and {@link readInternalState} is what
 * narrows it back.
 */
const bridge = stateBridge<InternalSketchState<SketchKind, unknown>>('@knotkit/scalar-sketch/internal-state@1')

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
  bridge.attach(structure, state as InternalSketchState<SketchKind, unknown>)
}

/**
 * Read private family state through the duplicate-copy-safe package bridge.
 *
 * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE` when the
 * value carries no state, or `WRONG_FAMILY` when a different sketch family
 * owns it.
 */
export function readInternalState<Kind extends SketchKind, Data = unknown>(
  structure: unknown,
  expectedFamily: Kind,
): InternalSketchState<Kind, Data> {
  const state = bridge.stateOf(structure)

  if (state === undefined) {
    throw new ScalarSketchInvalidInputError(
      'FOREIGN_STRUCTURE',
      'No internal state is registered for this value by @knotkit/scalar-sketch',
    )
  }

  // A bridge returns whatever was attached, and a forged own property can
  // attach a primitive. That is a foreign value, not a foreign family.
  if (typeof state !== 'object') {
    throw new ScalarSketchInvalidInputError(
      'FOREIGN_STRUCTURE',
      'The value carries state that is not a scalar-sketch state object',
    )
  }

  // The family tag is read through its own descriptor, never as a property
  // access: an accessor-backed `family` is not a tag, and invoking it would run
  // caller-supplied code from a value this package is already treating as
  // foreign.
  const familyDescriptor = Object.getOwnPropertyDescriptor(state, 'family')

  if (familyDescriptor === undefined || !Object.hasOwn(familyDescriptor, 'value')) {
    throw new ScalarSketchInvalidInputError('WRONG_FAMILY', 'Registered scalar-sketch state has no family tag')
  }

  const family = familyDescriptor.value

  if (typeof family !== 'string') {
    throw new ScalarSketchInvalidInputError('WRONG_FAMILY', 'Registered scalar-sketch state has no family tag')
  }

  if (family !== expectedFamily) {
    throw new ScalarSketchInvalidInputError(
      'WRONG_FAMILY',
      `Expected ${expectedFamily} state but received a different scalar-sketch family`,
    )
  }

  return state as InternalSketchState<Kind, Data>
}
