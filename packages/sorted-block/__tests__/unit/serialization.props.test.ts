import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { compareBytes } from 'knotkit/key-encoding'
import { editArtifact } from 'knotkit/testing'
import { inspectEnvelope } from 'knotkit/wire'
import type { SortedBlock } from '../../src'
import { deserializeSortedBlock, serializeSortedBlock } from '../../src/wire'
import { restartInterval, sortedEntries } from './helpers/arbitraries'
import { factories, parseFailure, plain } from './helpers/harness'

const options = { seed: 9_403, numRuns: 400 }
const BLOCK_SECTION = 1

/** A decoded block must satisfy every invariant a built one does, whatever bytes it came from. */
function expectConsistent(block: SortedBlock): void {
  const entries = [...block]

  expect(entries).toHaveLength(block.size)

  for (let index = 1; index < entries.length; index += 1) {
    expect(compareBytes(entries[index - 1][0], entries[index][0])).toBe(-1)
  }

  for (const [key, value] of entries) {
    expect(block.get(key)).toStrictEqual(value)
  }

  expect(block.firstKey).toStrictEqual(entries.at(0)?.[0])
  expect(block.lastKey).toStrictEqual(entries.at(-1)?.[0])
  expect(plain(deserializeSortedBlock(serializeSortedBlock(block)))).toStrictEqual(plain(entries))
}

/** Decode `bytes` and hold the outcome to the contract: a `CORRUPT_BLOCK_PAYLOAD` rejection or a consistent block. */
function expectRejectedOrConsistent(bytes: Uint8Array): void {
  let failure: unknown

  try {
    expectConsistent(deserializeSortedBlock(bytes))
  } catch (caught) {
    failure = caught
  }

  expect([undefined, parseFailure('CORRUPT_BLOCK_PAYLOAD')]).toContainEqual(failure)
}

describe.each(factories)('%s', (_kind, create) => {
  it('round-trips every block through serializeSortedBlock', () => {
    fc.assert(
      fc.property(sortedEntries, restartInterval, (model, interval) => {
        const block = create(model, { restartInterval: interval })
        const restored = deserializeSortedBlock(serializeSortedBlock(block))

        expect(restored.kind).toBe(block.kind)
        expect(restored.byteLength).toBe(block.byteLength)
        expect(plain(restored)).toStrictEqual(plain(model))
      }),
      options,
    )
  })

  it('either rejects a corrupted payload as CORRUPT_BLOCK_PAYLOAD or decodes a consistent block', () => {
    const corruption = fc.array(fc.tuple(fc.nat(), fc.integer({ min: 0, max: 255 })), { minLength: 1, maxLength: 4 })

    fc.assert(
      fc.property(
        sortedEntries,
        restartInterval,
        corruption,
        fc.integer({ min: -3, max: 3 }),
        (model, interval, writes, resize) => {
          const artifact = serializeSortedBlock(create(model, { restartInterval: interval }))
          const damaged = editArtifact(artifact, {
            sections: {
              [BLOCK_SECTION]: (bytes) => {
                const resized = new Uint8Array(Math.max(0, bytes.byteLength + resize))

                resized.set(bytes.subarray(0, resized.byteLength))

                for (const [position, byte] of writes) {
                  if (resized.byteLength > 0) {
                    resized[position % resized.byteLength] = byte
                  }
                }

                return resized
              },
            },
          })

          expectRejectedOrConsistent(damaged)
        },
      ),
      options,
    )
  })

  it('either rejects arbitrary payload bytes as CORRUPT_BLOCK_PAYLOAD or decodes a consistent block', () => {
    const sample = serializeSortedBlock(create([]))

    expect(inspectEnvelope(sample).sections).toHaveLength(1)
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 64 }),
        fc.nat({ max: 4 }),
        fc.nat({ max: 6 }),
        (body, restarts, entries) => {
          const payload = new Uint8Array(body.byteLength + 8)

          payload.set(body)
          const view = new DataView(payload.buffer)

          view.setUint32(body.byteLength, restarts, true)
          view.setUint32(body.byteLength + 4, entries, true)
          const bytes = editArtifact(sample, { sections: { [BLOCK_SECTION]: () => payload } })

          expectRejectedOrConsistent(bytes)
        },
      ),
      options,
    )
  })
})
