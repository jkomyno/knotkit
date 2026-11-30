import { expect, it } from 'bun:test'
import { sha256Hex } from 'knotkit/testing'
import { loadFixtures, widths } from '../support/fixtures'
import { collect, referenceMinima, scans } from '../support/scans'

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
    ['random', 16384, 'c5745d1a9d5e229fdadc350f3a0d100e4a40020d68e180be06d5eaab97837eb2'],
    ['increasing', 16384, '8b241a35fe3c9e6d42cfcf3ff7d9b6d8be3ba9b1c94dadf85071960d7ef9fa13'],
    ['decreasing', 16384, 'fcf798f50801363a014747fa04a6b25d1e7a49539f1d98a1cd5e8e3f4121f41f'],
    ['duplicate-heavy', 16384, '0d8d5dc1935b2fa47e9f5c826ce261fc5b506e9947d36425d561a93902911a45'],
  ])
})

for (const { name, load } of fixtures) {
  const values = load()

  for (const width of widths) {
    const expected = referenceMinima(values, width)

    it.each(scans)(`%s matches every emitted value and position (input = ${name}, width = ${width})`, (_name, scan) => {
      expect(collect(scan, values, width, (a, b) => a - b)).toEqual(expected)
    })
  }
}
