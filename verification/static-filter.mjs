import assert from 'node:assert/strict'
import { __STATIC_FILTER_LAYOUTS } from 'knotkit/static-filter'
import { serializeStaticFilter } from 'knotkit/static-filter/wire'

// Mirrors StaticFilter.tla: five insertable key groups, then two groups that no action inserts. Group i holds the
// `width` key numbers from `stride * i` (zero-based).
const singletons = [[], [0], [0, 0], [1], [255, 1, 2], [2], [9, 9, 9]].map((key) => Uint8Array.from(key))
const scenarios = [
  // Seven distinct keys mixing the empty key, a zero byte and its repetition.
  { scenario: 'singletons', stride: 1, width: 1, depth: 5, key: (n) => singletons[n] },
  // Groups of 200 two-byte keys overlapping their neighbors by 100, so a build reaches 600 distinct keys.
  { scenario: 'overlapping-groups', stride: 100, width: 200, depth: 4, key: (n) => Uint8Array.of(n >> 8, n & 0xff) },
]
const seeds = [0n, 2n ** 64n - 1n]
const groups = 5
const extra = 2

export const staticFilter = []

for (const { scenario, stride, width, depth, key } of scenarios) {
  const group = (i) => Array.from({ length: width }, (_, j) => key(stride * i + j))
  const probes = Array.from({ length: groups + extra }, (_, i) => group(i))

  for (const [kind, factory] of Object.entries(__STATIC_FILTER_LAYOUTS)) {
    staticFilter.push({
      pkg: 'static-filter',
      kinds: [kind],
      factory: factory.name,
      scenario,
      model: 'StaticFilter',
      constants: `Stride = ${stride} Width = ${width}`,
      actions: Array.from({ length: groups }, (_, i) => `keys(group ${i + 1})`),
      depth,
      replay(history) {
        const keys = history.flatMap((op) => group(op - 1))
        const filters = seeds.map((seed) => factory(keys, { seed }))
        const [filter] = filters

        assert.equal(filter.kind, kind)
        assert.equal(filter.fingerprintBits, kind === 'binary-fuse-8' ? 8 : 16)

        for (const built of filters) {
          assert.equal(built.size, filter.size)
        }

        // Order, repetition and a second build of the same input must not change the bytes.
        const distinct = [...new Map(keys.map((bytes) => [bytes.toHex(), bytes])).values()]
        const expected = serializeStaticFilter(filter).toHex()
        const identical = [keys, keys.toReversed(), distinct, distinct.toReversed()].every(
          (input) => serializeStaticFilter(factory(input)).toHex() === expected,
        )

        return [
          filter.size,
          filters.map((built) =>
            probes.map((row) => [
              row.every((bytes) => built.mightContain(bytes)),
              row.some((bytes) => built.mightContain(bytes)),
            ]),
          ),
          filter.falsePositiveRateEstimate === 0 && filter.byteLength === 0,
          identical,
        ]
      },
    })
  }
}
