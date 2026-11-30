import { test } from 'bun:test'
import { stringCodec } from 'knotkit/wire'
import fc from 'fast-check'
import { snapshotSet } from '../../src'
import { deserializeSnapshotSet, serializeSnapshotSet } from '../../src/wire'

type Operation =
  | { readonly kind: 'add'; readonly value: string }
  | { readonly kind: 'delete'; readonly value: string }
  | { readonly kind: 'create-snapshot' }

const operationArbitrary: fc.Arbitrary<Operation> = fc.oneof(
  fc.record({ kind: fc.constant('add' as const), value: fc.constantFrom('a', 'b', 'c', 'd') }),
  fc.record({ kind: fc.constant('delete' as const), value: fc.constantFrom('a', 'b', 'c', 'd') }),
  fc.record({ kind: fc.constant('create-snapshot' as const) }),
)

test('binary round trip preserves every minted snapshot and reaches a byte fixed point', () => {
  fc.assert(
    fc.property(fc.array(operationArbitrary, { maxLength: 100 }), (operations) => {
      const source = snapshotSet<string>()
      const snapshotIds: number[] = []

      for (const operation of operations) {
        if (operation.kind === 'add') {
          source.add(operation.value)
        } else if (operation.kind === 'delete') {
          source.delete(operation.value)
        } else {
          snapshotIds.push(source.createSnapshot())
        }
      }

      const bytes = serializeSnapshotSet(source, stringCodec)
      const restored = deserializeSnapshotSet(bytes, { codec: stringCodec })
      const serializedAgain = serializeSnapshotSet(restored, stringCodec)

      if (!equalBytes(bytes, serializedAgain)) {
        return false
      }

      for (const id of snapshotIds) {
        for (const value of ['a', 'b', 'c', 'd']) {
          if (source.hasAt(id, value) !== restored.hasAt(id, value)) {
            return false
          }
        }

        if (JSON.stringify([...source.valuesAt(id)]) !== JSON.stringify([...restored.valuesAt(id)])) {
          return false
        }
      }

      return true
    }),
  )
})

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}
