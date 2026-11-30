import { expect, it } from 'bun:test'
import { sha256Hex } from 'knotkit/testing'
import { sortWindowMedians } from 'src'
import { loadFixtures, widths } from '../support/fixtures'
import { collect, maintainedScans } from '../support/scans'

const fixtures = loadFixtures()
it('replays the pinned stream inventory', async () => {
  expect(
    await Promise.all(
      fixtures.map(async ({ name, load }) => {
        const values = load()

        return [name, values.length, await sha256Hex(JSON.stringify(values))]
      }),
    ),
  ).toEqual([
    ['random', 16384, '16674250990e4ef4d9be86279c386bbc8fd353dee796ba9912759a016ed4d7d8'],
    ['increasing', 16384, '8b241a35fe3c9e6d42cfcf3ff7d9b6d8be3ba9b1c94dadf85071960d7ef9fa13'],
    ['duplicate-heavy', 16384, '0d8d5dc1935b2fa47e9f5c826ce261fc5b506e9947d36425d561a93902911a45'],
  ])
})

for (const { name, load } of fixtures) {
  const values = load()

  for (const width of widths) {
    it(`matches every sorted window on ${name} (width = ${width})`, () => {
      const expected = collect(sortWindowMedians, values, width)

      for (const [, scan] of maintainedScans) {
        expect(collect(scan, values, width)).toEqual(expected)
      }
    })
  }
}
