import { describe, test } from 'bun:test'
import { stringCodec } from 'knotkit/wire'
import fc from 'fast-check'
import { GROWABLE_DISJOINT_SET_KINDS, __GROWABLE_DISJOINT_SET_LAYOUTS } from '../../src'
import { deserializeDisjointSet, serializeDisjointSet } from '../../src/wire'

const caseArbitrary = fc.uniqueArray(fc.string(), { maxLength: 30 }).chain((elements) =>
  fc.record({
    elements: fc.constant(elements),
    unions: fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 60 }),
  }),
)

describe.each(GROWABLE_DISJOINT_SET_KINDS)('binary properties of %s', (kind) => {
  test('preserves partitions and reaches a byte fixed point', () => {
    fc.assert(
      fc.property(caseArbitrary, ({ elements, unions }) => {
        const source = __GROWABLE_DISJOINT_SET_LAYOUTS[kind](elements)

        for (const [left, right] of unions) {
          if (elements.length > 0) {
            source.unite(elements[left % elements.length], elements[right % elements.length])
          }
        }

        const bytes = serializeDisjointSet(source, stringCodec)
        const restored = deserializeDisjointSet(bytes, {
          codec: stringCodec,
          create: __GROWABLE_DISJOINT_SET_LAYOUTS[kind],
        })
        const serializedAgain = serializeDisjointSet(restored, stringCodec)

        return (
          serializedAgain.length === bytes.length &&
          serializedAgain.every((byte, index) => byte === bytes[index]) &&
          elements.every((left) =>
            elements.every((right) => restored.areConnected(left, right) === source.areConnected(left, right)),
          )
        )
      }),
    )
  })
})
