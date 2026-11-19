import { expect, test } from 'bun:test'
import { runtimeRecord } from '../support/cases'

test('Bun replays the pinned corpus and candidate totals', () => {
  const record = runtimeRecord()
  expect(record.digest).toBe('72f55be3f475821f')
  expect(record.documents).toBe(400)
  expect(record.plantedPairs).toBe(120)
  expect(record.exhaustive.candidateCount).toBe(79_800)
  expect(record.exhaustive.pairs).toHaveLength(62)
  expect(record.settings.map(({ candidateCount }) => candidateCount)).toEqual([77, 101, 153])
  for (const setting of record.settings) {
    expect(setting.pairs).toEqual(record.exhaustive.pairs)
    expect(setting.groups).toEqual(record.exhaustive.groups)
  }
})
