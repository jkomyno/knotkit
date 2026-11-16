// Violates `knotkit/error-code-spelling` through the canonical pattern: the
// literals live in a private array, and the export freezes a reference to it.
const fixtureCodes = ['lowerCaseInPrivateArray'] as const

export const FIXTURE_INDIRECT_ERROR_CODES: Readonly<typeof fixtureCodes> = Object.freeze(fixtureCodes)
