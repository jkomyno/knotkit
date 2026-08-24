import { type GrowableDisjointSetFactory, objectDisjointSet, soaDisjointSet } from 'src'

/** Both factories implement the same contract, so every suite runs against both. */
export const factories: [name: string, create: GrowableDisjointSetFactory][] = [
  ['objectDisjointSet', objectDisjointSet],
  ['soaDisjointSet', soaDisjointSet],
]

/** Send a serialized disjoint set through JSON, the way a caller persisting one would. */
export const throughJson = <Serialized>(serialized: Serialized): Serialized =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(serialized)) as Serialized

/**
 * Run `fn` and return the error it throws, so assertions on the error's shape
 * run unconditionally rather than inside a `try`/`catch` (which `expect`
 * cannot see into, and which vitest's `no-conditional-expect` rule flags).
 *
 * @throws {Error} When `fn` does not throw.
 */
export function captureError(fn: () => void): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }

  throw new Error('Expected function to throw')
}
