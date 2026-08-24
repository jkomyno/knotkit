/**
 * Base class for every error thrown by a knotkit package.
 *
 * `_tag` discriminates by failure category independently of the concrete
 * class identity, so it survives serialization, realms, and duplicate bundle
 * copies the way `instanceof` does not — the same reasoning this repo applies
 * to `kind` on interchangeable data-structure implementations. `packageName`
 * identifies the package that raised the error, while `code` identifies the
 * exact cause within that package and category.
 */
export abstract class KnotkitError extends Error {
  abstract readonly packageName: `@knotkit/${string}`
  abstract readonly _tag: string
  abstract readonly code: string

  constructor(message: string) {
    super(message)
    this.name = this.constructor.name
  }
}

/**
 * Thrown when a caller passes an argument or object that violates a public
 * contract: an out-of-range value, a malformed id, or an object not produced
 * by the package's own factories.
 *
 * Abstract so every concrete instance belongs to the throwing package's own
 * subclass, which fixes `Code` to that package's error-code union and gives
 * `.name` a package-specific value.
 */
export abstract class InvalidInputError<Code extends string> extends KnotkitError {
  readonly _tag = 'InvalidInputError' as const

  constructor(
    readonly code: Code,
    message: string,
  ) {
    super(message)
  }
}

/**
 * Thrown when decoding a serialized payload that is malformed, internally
 * inconsistent, or fails element validation.
 *
 * Abstract for the same reason as {@link InvalidInputError}.
 */
export abstract class ParseError<Code extends string> extends KnotkitError {
  readonly _tag = 'ParseError' as const

  constructor(
    readonly code: Code,
    message: string,
  ) {
    super(message)
  }
}

/**
 * Format an unknown value for an error message without allowing its
 * `toString` or `Symbol.toPrimitive` implementation to replace the caller's
 * intended error.
 */
export function safeString(value: unknown): string {
  try {
    return String(value)
  } catch {
    return '[unstringifiable]'
  }
}

/**
 * Assert that every element of `values` satisfies `isElement`, narrowing its
 * type. Throws the error `makeError` builds for the first element that
 * fails, naming its index.
 *
 * Factored out because more than one package builds this same
 * find-the-first-invalid-element check around its own {@link ParseError}
 * subclass when decoding a serialized payload's element array.
 */
export function assertElements<T>(
  values: readonly unknown[],
  isElement: (value: unknown) => value is T,
  makeError: (invalidIndex: number) => KnotkitError,
): asserts values is readonly T[] {
  const invalidIndex = values.findIndex((value) => !isElement(value))

  if (invalidIndex !== -1) {
    throw makeError(invalidIndex)
  }
}
