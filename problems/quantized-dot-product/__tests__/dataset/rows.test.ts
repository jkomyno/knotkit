import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'bun:test'
import { DOT_PRODUCTS, packWeights } from 'src'
import { loadFixtures } from '../support/fixtures'

it('reproduces both benchmark rows and their packed dot products', () => {
  const bytes = readFileSync(new URL('../../fixtures/rows.json', import.meta.url))

  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    '18803ed628335c518090b2d7ec748c3c7ad08eb4a39966912b57417f41878c04',
  )
  const fixtures = loadFixtures()

  expect(fixtures.map(({ name, length }) => [name, length])).toEqual([
    ['short', 128],
    ['long', 65539],
  ])

  for (const fixture of fixtures) {
    const { weights, input } = fixture.load()
    const packed = packWeights(weights)
    const expected = fixture.name === 'short' ? 2.2395426188595593 : 120.3669588699704

    for (const dot of Object.values(DOT_PRODUCTS)) {
      expect(dot(packed, input)).toBe(expected)
    }
  }
})
