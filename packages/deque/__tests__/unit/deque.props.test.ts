import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import type { Deque } from '../../src'
import { factories } from './helpers/harness'
import { type DequeCommand, type Outcome, applyToModel, dequeModel } from './helpers/model'

const command: fc.Arbitrary<DequeCommand> = fc.oneof(
  fc.record({ op: fc.constantFrom('pushBack' as const, 'pushFront' as const), value: fc.integer() }),
  fc.record({
    op: fc.constantFrom(
      'popBack' as const,
      'popFront' as const,
      'peekBack' as const,
      'peekFront' as const,
      'clear' as const,
    ),
  }),
  fc.record({ op: fc.constant('at' as const), index: fc.integer({ min: -12, max: 12 }) }),
)

const capacity: fc.Arbitrary<number | undefined> = fc.option(fc.integer({ min: 1, max: 40 }), { nil: undefined })

function applyToDeque(deque: Deque<number>, step: DequeCommand): Outcome {
  try {
    switch (step.op) {
      case 'pushBack':
        return { value: deque.pushBack(step.value) }
      case 'pushFront':
        return { value: deque.pushFront(step.value) }
      case 'at':
        return { value: deque.at(step.index) }
      case 'clear':
        deque.clear()
        return { value: undefined }
      default:
        return { value: deque[step.op]() }
    }
  } catch (error) {
    return { code: (error as { code: string }).code }
  }
}

describe.each(factories)('%s', (_kind, create) => {
  it('matches an Array model on every return value, thrown code, and size', () => {
    fc.assert(
      fc.property(
        capacity,
        fc.array(fc.integer(), { maxLength: 48 }),
        fc.array(command, { maxLength: 200 }),
        (bound, items, steps) => {
          const deque = create({ items, capacity: bound })
          const model = dequeModel(bound ?? Number.POSITIVE_INFINITY)

          for (const item of items) {
            applyToModel(model, { op: 'pushBack', value: item })
          }

          for (const step of steps) {
            expect(applyToDeque(deque, step)).toEqual(applyToModel(model, step))
            expect(deque.size).toBe(model.items.length)
          }

          expect([...deque]).toEqual(model.items)
        },
      ),
    )
  })

  it('reads the same elements by index, from either end, as it iterates', () => {
    fc.assert(
      fc.property(fc.array(command, { maxLength: 100 }), (steps) => {
        const deque = create()

        for (const step of steps) {
          applyToDeque(deque, step)
        }

        const walked = [...deque.values()]

        expect(walked).toEqual(Array.from({ length: deque.size }, (_, index) => deque.at(index)))

        for (let back = 1; back <= deque.size; back += 1) {
          expect(deque.at(-back)).toBe(deque.at(deque.size - back))
        }
      }),
    )
  })
})
