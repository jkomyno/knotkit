import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { serializeStaticFilter } from '../../src/wire'
import { keyLists, seeds } from './helpers/arbitraries'
import { artifactFields, distinctCount, factories, referenceContains } from './helpers/harness'

const options = { seed: 4_211, numRuns: 200 }

describe.each(factories)('%s', (_kind, create) => {
  it('answers true for every key it was built from, and counts distinct keys', () => {
    fc.assert(
      fc.property(keyLists, seeds, (values, seed) => {
        const filter = create(values, { seed })

        expect(filter.size).toBe(distinctCount(values))
        expect(values.every((key) => filter.mightContain(key))).toBe(true)
      }),
      options,
    )
  })

  it('serializes to the same bytes whatever order the keys arrive in', () => {
    fc.assert(
      fc.property(
        keyLists.chain((values) =>
          fc.tuple(fc.constant(values), fc.shuffledSubarray(values, { minLength: values.length })),
        ),
        seeds,
        ([values, shuffled], seed) => {
          expect(serializeStaticFilter(create(shuffled, { seed }))).toStrictEqual(
            serializeStaticFilter(create(values, { seed })),
          )
        },
      ),
      options,
    )
  })

  it('agrees with a bigint transcription of the reference probe on present and absent keys', () => {
    fc.assert(
      fc.property(keyLists, keyLists, seeds, (present, probes, seed) => {
        const filter = create(present, { seed })
        const fields = artifactFields(serializeStaticFilter(filter), filter.fingerprintBits)

        for (const key of [...present, ...probes]) {
          expect(filter.mightContain(key)).toBe(referenceContains(fields, filter.fingerprintBits, key))
        }
      }),
      options,
    )
  })

  it('lays out an empty filter with no segments and no slots', () => {
    const filter = create([])
    const fields = artifactFields(serializeStaticFilter(filter), filter.fingerprintBits)

    expect([fields.segmentLength, fields.segmentCountLength, fields.fingerprints.length]).toStrictEqual([0, 0, 0])
  })

  it('lays out slots as the reference geometry: three adjacent power-of-two segments or more, one slot per key', () => {
    fc.assert(
      fc.property(
        keyLists.filter((values) => values.length > 0),
        (values) => {
          const filter = create(values)
          const fields = artifactFields(serializeStaticFilter(filter), filter.fingerprintBits)
          const slots = fields.fingerprints.length

          expect(Number.isInteger(Math.log2(fields.segmentLength))).toBe(true)
          expect(fields.segmentCountLength % fields.segmentLength).toBe(0)
          expect(slots).toBe(fields.segmentCountLength + 2 * fields.segmentLength)
          expect(slots).toBeGreaterThanOrEqual(filter.size)
          expect(filter.byteLength).toBe((slots * filter.fingerprintBits) / 8)
        },
      ),
      options,
    )
  })
})
