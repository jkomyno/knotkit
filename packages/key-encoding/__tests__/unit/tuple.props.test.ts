import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import type { KeyTuplePart } from '../../src'
import { compareBytes, decodeKeyTuple, encodeKeyTuple } from '../../src'
import { keyString, keyTuple, partSchema, tupleFor, uint64 } from './helpers/arbitraries'
import { codePointCompare, naturalCompare, referenceTupleCompare } from './helpers/model'
import { attempt, rejectsOrAccepts } from './helpers/outcome'

const options = { seed: 6021, numRuns: 500 }

/** The tuple `decodeKeyTuple` returns for `parts`: every direction explicit, `-0` read back as `0`. */
function canonical(parts: readonly KeyTuplePart[]): KeyTuplePart[] {
  return parts.map(
    (part) =>
      ({
        ...part,
        value: part.value === 0 ? 0 : part.value,
        direction: part.direction ?? 'ascending',
      }) as KeyTuplePart,
  )
}

describe('encodeKeyTuple', () => {
  it('orders tuples over one schema lexicographically, each part in its direction', () => {
    fc.assert(
      fc.property(
        fc
          .array(partSchema, { minLength: 1, maxLength: 4 })
          .chain((schema) => fc.tuple(tupleFor(schema), tupleFor(schema))),
        ([left, right]) => {
          expect(compareBytes(encodeKeyTuple(left), encodeKeyTuple(right))).toBe<unknown>(
            referenceTupleCompare(left, right),
          )
        },
      ),
      options,
    )
  })

  it('sorts (userKey ascending, sequence descending) with the newest version of each key first', () => {
    const versionArbitrary = fc.tuple(fc.oneof(fc.constantFrom('a', 'ab', 'b'), keyString), uint64)

    fc.assert(
      fc.property(fc.array(versionArbitrary, { maxLength: 24 }), (versions) => {
        const byBytes = versions
          .map(([userKey, sequence]) => ({
            version: [userKey, sequence] as const,
            key: encodeKeyTuple([
              { kind: 'string', value: userKey },
              { kind: 'uint64', value: sequence, direction: 'descending' },
            ]),
          }))
          .toSorted((left, right) => compareBytes(left.key, right.key))
          .map(({ version }) => version)
        const byModel = versions.toSorted(
          ([leftKey, leftSequence], [rightKey, rightSequence]) =>
            codePointCompare(leftKey, rightKey) || naturalCompare(rightSequence, leftSequence),
        )

        expect(byBytes).toEqual(byModel)
      }),
      options,
    )
  })
})

describe('decodeKeyTuple', () => {
  it('round-trips every tuple', () => {
    fc.assert(
      fc.property(keyTuple, (parts) => {
        expect(decodeKeyTuple(encodeKeyTuple(parts))).toEqual(canonical(parts))
      }),
      options,
    )
  })

  it('decodes arbitrary bytes only to a tuple that re-encodes to exactly those bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 24 }), (bytes) => {
        const outcome = attempt(() => decodeKeyTuple(bytes))

        expect(rejectsOrAccepts(outcome, (parts) => compareBytes(encodeKeyTuple(parts), bytes) === 0)).toBe(true)
      }),
      options,
    )
  })

  it('decodes a corrupted valid key only to a tuple that re-encodes to the corrupted bytes', () => {
    const corrupted = fc
      .tuple(keyTuple, fc.nat(), fc.integer({ min: 0, max: 0xff }), fc.boolean())
      .filter(([parts]) => parts.length > 0)
      .map(([parts, position, byte, truncate]) => {
        const bytes = encodeKeyTuple(parts)
        const index = position % bytes.byteLength

        if (truncate) {
          return bytes.slice(0, index)
        }

        const copy = bytes.slice()

        copy[index] = byte
        return copy
      })

    fc.assert(
      fc.property(corrupted, (bytes) => {
        const outcome = attempt(() => decodeKeyTuple(bytes))

        expect(rejectsOrAccepts(outcome, (parts) => compareBytes(encodeKeyTuple(parts), bytes) === 0)).toBe(true)
      }),
      options,
    )
  })
})
