import { methodOrder, parseMeasurement } from 'src/measurement'
import { describe, expect, it } from 'bun:test'
import { TRACE_SETTINGS, assistedTrace as assisted, targetTrace as target } from '../support/traces'

const expectation = {
  split: 'development',
  configurationId: target.configurationId,
  corpusSha256: 'c'.repeat(64),
  selectionSha256: null,
  prompts: [{ id: target.promptId, stratum: 'math', sha256: target.promptSha256 }],
  settings: { ...TRACE_SETTINGS, draftLengths: [2], seeds: [1729], orderSeed: 81173 },
} as const

const rows = (await methodOrder(target.promptId, target.seed, [0, 2], expectation.settings.orderSeed)).map(
  (length, order) => ({
    ...(length === 0 ? target : assisted),
    order,
  }),
)
const measurement = {
  schemaVersion: 1,
  split: expectation.split,
  configurationId: expectation.configurationId,
  corpusSha256: expectation.corpusSha256,
  selectionSha256: null,
  rows,
}

describe('methodOrder', () => {
  it('replays the pinned block randomization used by the measurement runner', async () => {
    expect(await methodOrder('development-prose-01', 1729, [0, 2, 4, 6], 81173)).toEqual([4, 0, 2, 6])
    expect(await methodOrder('development-prose-01', 2718, [0, 2, 4, 6], 81173)).toEqual([4, 2, 6, 0])
  })
})

describe('parseMeasurement', () => {
  it('allows exactly one row for every method in the block', async () => {
    await expect(parseMeasurement(measurement, expectation)).resolves.toEqual<unknown>(measurement)
  })

  it.each([
    ['missing method', [rows[0]]],
    ['duplicate method', [rows[0], rows[0]]],
    ['wrong seeded order', rows.toReversed()],
  ])('rejects a block with %s', async (_name, alteredRows) => {
    await expect(parseMeasurement({ ...measurement, rows: alteredRows }, expectation)).rejects.toThrow(
      expect.objectContaining({ code: 'INVALID_MEASUREMENT' }),
    )
  })

  it('rejects rows attributed to a different input freeze', async () => {
    await expect(parseMeasurement({ ...measurement, corpusSha256: 'd'.repeat(64) }, expectation)).rejects.toThrow(
      expect.objectContaining({ code: 'INVALID_MEASUREMENT' }),
    )
  })
})
