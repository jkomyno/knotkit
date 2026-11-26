import type { KeyTuplePart } from '../../../src'

/**
 * Independent oracles for the order properties. Each is written for clarity rather than speed and shares no code with
 * `src/`, so a defect in the codec cannot also hide in the reference.
 */

/** Unsigned lexicographic order over plain byte arrays, with a shorter prefix first. */
export function referenceCompare(left: Uint8Array, right: Uint8Array): number {
  const a = [...left]
  const b = [...right]

  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    if (a[index] !== b[index]) {
      return Math.sign(a[index] - b[index])
    }
  }

  return Math.sign(a.length - b.length)
}

/** Three-way comparison of two primitives under `<`. */
export function naturalCompare<T extends number | bigint>(left: T, right: T): number {
  if (left < right) {
    return -1
  }

  return left > right ? 1 : 0
}

/** Order of two well-formed strings by Unicode code point, which UTF-8 bytes preserve. */
export function codePointCompare(left: string, right: string): number {
  const a = Array.from(left, (character) => character.codePointAt(0) ?? 0)
  const b = Array.from(right, (character) => character.codePointAt(0) ?? 0)

  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    if (a[index] !== b[index]) {
      return Math.sign(a[index] - b[index])
    }
  }

  return Math.sign(a.length - b.length)
}

/** Reference order of one part's value, before its direction is applied. */
function comparePartValue(left: KeyTuplePart, right: KeyTuplePart): number {
  switch (left.kind) {
    case 'bytes': {
      return referenceCompare(left.value, right.value as Uint8Array)
    }
    case 'string': {
      return codePointCompare(left.value, right.value as string)
    }
    default: {
      return naturalCompare(left.value, right.value as typeof left.value)
    }
  }
}

/** Lexicographic tuple order over one schema: each part in its direction, a prefix before its extensions. */
export function referenceTupleCompare(left: readonly KeyTuplePart[], right: readonly KeyTuplePart[]): number {
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const order = comparePartValue(left[index], right[index])

    if (order !== 0) {
      return left[index].direction === 'descending' ? -order : order
    }
  }

  return Math.sign(left.length - right.length)
}
