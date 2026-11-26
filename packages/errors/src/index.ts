/**
 * Where an error was thrown: the address of a published module, `knotkit/<name>`, or the name of one of this
 * repository's private problem workspaces.
 */
type ModuleName = `knotkit/${string}` | `@knotkit/problem-${string}`

const MODULE_NAME_PREFIXES = ['knotkit/', '@knotkit/problem-'] as const

/**
 * Base class for every error thrown by a knotkit package.
 *
 * `moduleName`, `_tag`, and `code` let callers inspect a failure without
 * depending on a package-specific subclass identity. This matters when more
 * than one copy of a package is loaded and concrete `instanceof` checks are
 * unreliable.
 */
export abstract class KnotkitError extends Error {
  abstract readonly moduleName: ModuleName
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
 * Structural shape shared by every Knotkit error, independent of class identity.
 *
 * Use it in a `catch` clause where the concrete class may come from another realm or
 * a duplicate bundle copy, so `instanceof` would report a false negative.
 */
export interface KnotkitErrorShape {
  readonly moduleName: ModuleName
  readonly _tag: string
  readonly code: string
  readonly message: string
}

/** A Knotkit error whose category is `InvalidInputError`. */
export interface InvalidInputErrorShape extends KnotkitErrorShape {
  readonly _tag: 'InvalidInputError'
}

/** A Knotkit error whose category is `ParseError`. */
export interface ParseErrorShape extends KnotkitErrorShape {
  readonly _tag: 'ParseError'
}

/**
 * Whether `value` carries the `moduleName`, `_tag`, `code`, and `message` fields every Knotkit error
 * exposes. Structural, so it recognises an error from another realm or a duplicate bundle copy.
 */
export function isKnotkitError(value: unknown): value is KnotkitErrorShape {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const candidate = value as Record<string, unknown>

  return (
    typeof candidate.moduleName === 'string' &&
    hasModuleNamePrefix(candidate.moduleName) &&
    typeof candidate._tag === 'string' &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  )
}

function hasModuleNamePrefix(moduleName: string): boolean {
  return MODULE_NAME_PREFIXES.some((prefix) => moduleName.startsWith(prefix))
}

/** Whether `value` is a Knotkit error in the `InvalidInputError` category. */
export function isInvalidInputError(value: unknown): value is InvalidInputErrorShape {
  return isKnotkitError(value) && value._tag === 'InvalidInputError'
}

/** Whether `value` is a Knotkit error in the `ParseError` category. */
export function isParseError(value: unknown): value is ParseErrorShape {
  return isKnotkitError(value) && value._tag === 'ParseError'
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
