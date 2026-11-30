import fc from 'fast-check'
import { editArtifact } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import type { StaticFilter } from '../../src'
import { deserializeStaticFilter, serializeStaticFilter } from '../../src/wire'
import { keyLists, seeds } from './helpers/arbitraries'
import { FINGERPRINTS_SECTION, PARAMETERS_SECTION, factories, keys, parseFailure } from './helpers/harness'

const options = { seed: 7_919, numRuns: 300 }
const probes = keys(64, 'probe-')

/** A decoded filter must hold every invariant a built one does, whatever bytes it came from. */
function expectConsistent(filter: StaticFilter): void {
  expect(filter.byteLength % (filter.fingerprintBits / 8)).toBe(0)
  expect(filter.size === 0).toBe(filter.byteLength === 0)

  for (const key of probes) {
    expect(typeof filter.mightContain(key)).toBe('boolean')
  }

  expect(serializeStaticFilter(deserializeStaticFilter(serializeStaticFilter(filter)))).toStrictEqual(
    serializeStaticFilter(filter),
  )
}

/** Decode `bytes` and hold the outcome to the contract: a `CORRUPT_FILTER_PAYLOAD` rejection or a consistent filter. */
function expectRejectedOrConsistent(bytes: Uint8Array): void {
  let failure: unknown

  try {
    expectConsistent(deserializeStaticFilter(bytes))
  } catch (caught) {
    failure = caught
  }

  expect([undefined, parseFailure('CORRUPT_FILTER_PAYLOAD')]).toContainEqual(failure)
}

function damage(writes: readonly (readonly [number, number])[], resize: number): (bytes: Uint8Array) => Uint8Array {
  return (bytes) => {
    const resized = new Uint8Array(Math.max(0, bytes.byteLength + resize))

    resized.set(bytes.subarray(0, resized.byteLength))

    for (const [position, byte] of writes) {
      if (resized.byteLength > 0) {
        resized[position % resized.byteLength] = byte
      }
    }

    return resized
  }
}

describe.each(factories)('%s', (_kind, create) => {
  it('round-trips every filter to identical bytes and identical answers', () => {
    fc.assert(
      fc.property(keyLists, seeds, (values, seed) => {
        const filter = create(values, { seed })
        const bytes = serializeStaticFilter(filter)
        const restored = deserializeStaticFilter(bytes)

        expect(serializeStaticFilter(restored)).toStrictEqual(bytes)
        expect(values.every((key) => restored.mightContain(key))).toBe(true)
        expect(probes.map((key) => restored.mightContain(key))).toStrictEqual(
          probes.map((key) => filter.mightContain(key)),
        )
      }),
      options,
    )
  })

  it('either rejects corrupted parameters or fingerprints as CORRUPT_FILTER_PAYLOAD or decodes a consistent filter', () => {
    const corruption = fc.array(fc.tuple(fc.nat(), fc.integer({ min: 0, max: 255 })), { minLength: 1, maxLength: 4 })

    fc.assert(
      fc.property(
        keyLists,
        fc.constantFrom(PARAMETERS_SECTION, FINGERPRINTS_SECTION),
        corruption,
        fc.integer({ min: -3, max: 3 }),
        (values, section, writes, resize) => {
          const artifact = serializeStaticFilter(create(values))

          expectRejectedOrConsistent(editArtifact(artifact, { sections: { [section]: damage(writes, resize) } }))
        },
      ),
      options,
    )
  })

  it('either rejects arbitrary parameter bytes as CORRUPT_FILTER_PAYLOAD or decodes a consistent filter', () => {
    const sample = serializeStaticFilter(create(keys(5)))

    fc.assert(
      fc.property(fc.uint8Array({ minLength: 26, maxLength: 30 }), (parameters) => {
        expectRejectedOrConsistent(editArtifact(sample, { sections: { [PARAMETERS_SECTION]: () => parameters } }))
      }),
      options,
    )
  })
})
