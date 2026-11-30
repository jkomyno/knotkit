import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import { layoutRows } from 'knotkit/testing'
import fc from 'fast-check'
import { INTERVAL_INDEX_KINDS, type IntervalIndex, __INTERVAL_INDEX_LAYOUTS } from '../../src'
import { type ReferenceIntervalIndex, referenceIntervalIndex } from './helpers/reference'

type Model = ReferenceIntervalIndex<number, number>
type Real = IntervalIndex<number, number>

const key = fc.integer({ min: -20, max: 20 })
const interval = fc.tuple(key, key).map(([a, b]) => (a <= b ? ([a, b] as const) : ([b, a] as const)))

const reversed = (a: number, b: number): number => b - a

function expectSameState(model: Model, real: Real): void {
  expect(real.size).toBe(model.entries.size)
  expect([...real]).toEqual(model.sorted())
}

const addCommand = ([start, end]: readonly [number, number], value: number): fc.Command<Model, Real> => ({
  check: () => true,
  run(model, real) {
    const id = real.add(start, end, value)

    expect(id).toBe(model.nextId)
    model.entries.set(id, { id, start, end, value })
    model.nextId++
    expectSameState(model, real)
  },
  toString: () => `add(${start}, ${end}, ${value})`,
})

const deleteCommand = (pick: number): fc.Command<Model, Real> => ({
  check: () => true,
  run(model, real) {
    // Pick a live id most of the time and a dead or never-issued one otherwise.
    const live = [...model.entries.keys()]
    const id = live.length > 0 && pick % 4 !== 0 ? live[pick % live.length] : pick % (model.nextId + 2)

    expect(real.delete(id)).toBe(model.entries.delete(id))
    expect(real.has(id)).toBe(false)
    expect(real.get(id)).toBeUndefined()
    expectSameState(model, real)
  },
  toString: () => `delete(#${pick})`,
})

const pointCommand = (point: number): fc.Command<Model, Real> => ({
  check: () => true,
  run(model, real) {
    expect([...real.atPoint(point)]).toEqual(model.overlapping(point, point))
  },
  toString: () => `atPoint(${point})`,
})

const overlappingCommand = ([start, end]: readonly [number, number]): fc.Command<Model, Real> => ({
  check: () => true,
  run(model, real) {
    expect([...real.overlapping(start, end)]).toEqual(model.overlapping(start, end))
  },
  toString: () => `overlapping(${start}, ${end})`,
})

const lookupCommand = (pick: number): fc.Command<Model, Real> => ({
  check: () => true,
  run(model, real) {
    const id = pick % (model.nextId + 1)

    expect(real.has(id)).toBe(model.entries.has(id))
    expect(real.get(id)).toEqual(model.entries.get(id))
  },
  toString: () => `has/get(#${pick})`,
})

const clearCommand = (): fc.Command<Model, Real> => ({
  check: () => true,
  run(model, real) {
    real.clear()
    model.entries.clear()
    expectSameState(model, real)
  },
  toString: () => 'clear()',
})

const commands = fc.commands<Model, Real>(
  [
    fc.tuple(interval, fc.integer()).map(([range, value]) => addCommand(range, value)),
    fc.tuple(interval, fc.integer()).map(([range, value]) => addCommand(range, value)),
    fc.nat().map(deleteCommand),
    key.map(pointCommand),
    interval.map(overlappingCommand),
    fc.nat().map(lookupCommand),
    fc.constant(clearCommand()),
  ],
  { maxCommands: 120 },
)

describe.each(layoutRows(INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS))('%s', (_kind, create) => {
  it('agrees with a brute-force map of entries throughout generated command sequences', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(interval, fc.integer()), { maxLength: 30 }), commands, (initial, sequence) => {
        const real = create<number, number>(
          numberOrder,
          initial.map(([[start, end], value]) => [start, end, value] as const),
        )
        const model = referenceIntervalIndex<number, number>(numberOrder)

        for (const [[start, end], value] of initial) {
          model.entries.set(model.nextId, { id: model.nextId, start, end, value })
          model.nextId++
        }

        expectSameState(model, real)
        fc.modelRun(() => ({ model, real }), sequence)
      }),
      { seed: 20261126, numRuns: 300 },
    )
  })

  it('agrees with the brute force under a reversed order', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(interval, fc.integer()), { maxLength: 60 }), interval, (initial, [low, high]) => {
        const real = create<number, number>(
          reversed,
          initial.map(([[start, end], value]) => [end, start, value] as const),
        )
        const model = referenceIntervalIndex<number, number>(reversed)

        for (const [[start, end], value] of initial) {
          model.entries.set(model.nextId, { id: model.nextId, start: end, end: start, value })
          model.nextId++
        }

        expect([...real]).toEqual(model.sorted())
        expect([...real.overlapping(high, low)]).toEqual(model.overlapping(high, low))
      }),
      { seed: 20261127, numRuns: 200 },
    )
  })
})
