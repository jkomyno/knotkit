import { EvolutionInvalidInputError, evolution } from 'src'
import type { EvolutionOptions, EvolutionSnapshot } from 'src'
import { splitmix32, uniformInt } from '@knotkit/prng'

function populationValues<T>(snapshot: EvolutionSnapshot<T>): T[] {
  return snapshot.population.map(({ value }) => value)
}

function replayableEvolution(seed: number) {
  return evolution({
    initialPopulation: [1, 4, 7],
    evaluate: (value) => value,
    objective: 'minimize',
    random: splitmix32(seed),
    nextPopulation: ({ snapshot, random }) => snapshot.population.map(({ value }) => value + uniformInt(random, 3) - 1),
  })
}

describe('evolution', () => {
  it('tracks an exact two-generation minimization', () => {
    const generations = [
      [2, 1, 3],
      [1, 5, 0],
    ]
    let nextIndex = 0
    const engine = evolution({
      initialPopulation: [4, 2, 3],
      evaluate: (value) => value,
      objective: 'minimize',
      random: () => 0,
      nextPopulation: () => generations[nextIndex++] ?? [],
    })

    expect(engine.kind).toBe('evolution')
    expect(engine.snapshot()).toMatchObject({
      kind: 'evolution-snapshot',
      generation: 0,
      generationBest: { value: 2, score: 2 },
      best: { value: 2, score: 2 },
      meanScore: 3,
      worstScore: 4,
      generationsWithoutImprovement: 0,
    })

    expect(engine.step()).toMatchObject({
      generation: 1,
      generationBest: { value: 1, score: 1 },
      best: { value: 1, score: 1 },
      meanScore: 2,
      worstScore: 3,
      generationsWithoutImprovement: 0,
    })

    const final = engine.step()
    expect(populationValues(final)).toEqual([1, 5, 0])
    expect(final).toMatchObject({
      generation: 2,
      generationBest: { value: 0, score: 0 },
      best: { value: 0, score: 0 },
      meanScore: 2,
      worstScore: 5,
      generationsWithoutImprovement: 0,
    })
  })

  it('tracks maximization and retains the first best candidate on ties', () => {
    const firstBest = { id: 'first', score: 7 }
    const generations = [
      [
        { id: 'later-tie', score: 7 },
        { id: 'generation-first', score: 6 },
      ],
      [
        { id: 'new-best', score: 9 },
        { id: 'new-low', score: 2 },
      ],
    ]
    let nextIndex = 0
    const engine = evolution({
      initialPopulation: [firstBest, { id: 'second', score: 7 }, { id: 'low', score: 1 }],
      evaluate: (candidate) => candidate.score,
      objective: 'maximize',
      random: () => 0,
      nextPopulation: () => generations[nextIndex++] ?? [],
    })

    const initial = engine.snapshot()
    expect(initial.generationBest.value).toBe(firstBest)
    expect(initial.best.value).toBe(firstBest)
    expect(initial.worstScore).toBe(1)

    const next = engine.step()
    expect(next.generationBest.value.id).toBe('later-tie')
    expect(next.best.value).toBe(firstBest)
    expect(next.meanScore).toBe(6.5)
    expect(next.generationsWithoutImprovement).toBe(1)
    expect(next.worstScore).toBe(6)

    expect(engine.step()).toMatchObject({
      generation: 2,
      generationBest: { value: { id: 'new-best', score: 9 }, score: 9 },
      best: { value: { id: 'new-best', score: 9 }, score: 9 },
      meanScore: 5.5,
      worstScore: 2,
      generationsWithoutImprovement: 0,
    })
  })

  it('evaluates once per candidate and never from snapshot', () => {
    let evaluations = 0
    let policyCalls = 0
    let randomCalls = 0
    const engine = evolution({
      initialPopulation: [1, 2],
      evaluate: (value) => {
        evaluations += 1
        return value
      },
      objective: 'minimize',
      random: () => {
        randomCalls += 1
        return 0
      },
      nextPopulation: ({ snapshot }) => {
        policyCalls += 1
        return snapshot.population.map(({ value }) => value + 1)
      },
    })

    expect(evaluations).toBe(2)
    expect(engine.snapshot()).toBe(engine.snapshot())
    expect(evaluations).toBe(2)
    expect(randomCalls).toBe(0)

    engine.step()
    expect(policyCalls).toBe(1)
    expect(evaluations).toBe(4)
    expect(randomCalls).toBe(0)
  })

  it('freezes owned records and copies population arrays', () => {
    const initial = [1, 2]
    const next = [3, 4]
    const engine = evolution({
      initialPopulation: initial,
      evaluate: (value) => value,
      objective: 'minimize',
      random: () => 0,
      nextPopulation: ({ snapshot }) => {
        expect(Object.isFrozen(snapshot)).toBe(true)
        return next
      },
    })

    initial.push(0)
    expect(populationValues(engine.snapshot())).toEqual([1, 2])
    expect(Object.isFrozen(engine.snapshot())).toBe(true)
    expect(Object.isFrozen(engine)).toBe(true)
    expect(Object.isFrozen(engine.snapshot().population)).toBe(true)
    expect(engine.snapshot().population.every(Object.isFrozen)).toBe(true)

    const stepped = engine.step()
    next.push(5)
    expect(populationValues(stepped)).toEqual([3, 4])
  })

  it('makes run(n) equal n repeated steps from equivalent sources', () => {
    const viaRun = replayableEvolution(42)
    const viaSteps = replayableEvolution(42)

    const runResult = viaRun.run(5)
    for (let index = 0; index < 5; index += 1) {
      viaSteps.step()
    }

    expect(runResult).toEqual(viaSteps.snapshot())
    expect(viaRun.run(0)).toBe(runResult)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects the non-finite score %s structurally',
    (score) => {
      expect(() =>
        evolution({
          initialPopulation: [score],
          evaluate: (value) => value,
          objective: 'minimize',
          random: () => 0,
          nextPopulation: () => [0],
        }),
      ).toThrowError(
        expect.objectContaining({
          packageName: '@knotkit/evolution',
          _tag: 'InvalidInputError',
          code: 'INVALID_SCORE',
        }),
      )
    },
  )

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects generation count %s', (generations) => {
    const engine = replayableEvolution(0)
    expect(() => engine.run(generations)).toThrowError(expect.objectContaining({ code: 'INVALID_GENERATION_COUNT' }))
    expect(engine.snapshot().generation).toBe(0)
  })

  it('rejects empty initial and next populations', () => {
    expect(() =>
      evolution({
        initialPopulation: [],
        evaluate: (value: number) => value,
        objective: 'minimize',
        random: () => 0,
        nextPopulation: () => [0],
      }),
    ).toThrowError(expect.objectContaining({ code: 'EMPTY_POPULATION' }))

    const engine = evolution({
      initialPopulation: [1],
      evaluate: (value) => value,
      objective: 'minimize',
      random: () => 0,
      nextPopulation: () => [],
    })
    expect(() => engine.step()).toThrowError(expect.objectContaining({ code: 'EMPTY_POPULATION' }))
    expect(engine.snapshot().generation).toBe(0)
  })

  it('keeps the current snapshot when a next-generation score is invalid', () => {
    const engine = evolution({
      initialPopulation: [1],
      evaluate: (value) => value,
      objective: 'minimize',
      random: () => 0,
      nextPopulation: () => [Number.NaN],
    })
    const initial = engine.snapshot()

    expect(() => engine.step()).toThrowError(expect.objectContaining({ code: 'INVALID_SCORE' }))
    expect(engine.snapshot()).toBe(initial)
  })

  it('rejects an invalid objective before evaluation', () => {
    let evaluations = 0
    const options: EvolutionOptions<number> = {
      initialPopulation: [1],
      evaluate: (value) => {
        evaluations += 1
        return value
      },
      objective: 'sideways' as unknown as EvolutionOptions<number>['objective'],
      random: () => 0,
      nextPopulation: () => [1],
    }

    expect(() => evolution(options)).toThrowError(expect.objectContaining({ code: 'INVALID_OBJECTIVE' }))
    expect(evaluations).toBe(0)
  })

  it('preserves callback exception identity', () => {
    const evaluationFailure = new Error('evaluation failed')
    expect(() =>
      evolution({
        initialPopulation: [1],
        evaluate: () => {
          throw evaluationFailure
        },
        objective: 'minimize',
        random: () => 0,
        nextPopulation: () => [1],
      }),
    ).toThrow(evaluationFailure)

    const policyFailure = new Error('policy failed')
    const engine = evolution({
      initialPopulation: [1],
      evaluate: (value) => value,
      objective: 'minimize',
      random: () => 0,
      nextPopulation: () => {
        throw policyFailure
      },
    })
    expect(() => engine.step()).toThrow(policyFailure)
  })

  it('exports its concrete invalid-input error', () => {
    expect(() =>
      evolution({
        initialPopulation: [],
        evaluate: (value: number) => value,
        objective: 'minimize',
        random: () => 0,
        nextPopulation: () => [0],
      }),
    ).toThrow(EvolutionInvalidInputError)
  })
})
