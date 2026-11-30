import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'bun:test'
import { dynamicAllocation, greedyAllocation } from 'src'
import { loadFixtures } from '../support/fixtures'

it('reproduces the storage and predicted loss of the benchmark allocations', () => {
  const bytes = readFileSync(new URL('../../fixtures/workloads.json', import.meta.url))

  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    '8d8dd618eb5b4345d6d9ab591ed1b20753b5cefbf98e65025e2fb1281086ed71',
  )
  const results = loadFixtures().map((f) => {
    const { problem, budget } = f.load()
    const exact = dynamicAllocation(problem, budget)!
    const greedy = greedyAllocation(problem, budget)!

    return [f.name, problem.layers.length, budget, exact.bits, exact.loss, greedy.bits, greedy.loss]
  })

  expect(results).toEqual([
    ['upgrade-trap', 3, 31, 31, 9, 29, 12],
    ['small', 9, 252, 251, 2172, 251, 2172],
    ['large', 48, 2064, 2064, 9568, 2063, 9583],
  ])
})
