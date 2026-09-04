import { splitmix32 } from '@knotkit/prng'
import { describe, test } from 'vitest'
import { evolution, inversionMutation, rankSelection, tournamentSelection } from 'src'
import type { EvolutionContext } from 'src'
import { BENCH_OPTIONS, benchmarkSink, displacement, LARGE_BENCH_OPTIONS, permutation, SEED } from './bench-support'

type Candidate = readonly number[]

/** Population shapes: candidate length is fixed, population size is the swept dimension. */
const CANDIDATE_LENGTH = 64
const POPULATIONS = [
  { size: 32, options: BENCH_OPTIONS },
  { size: 256, options: LARGE_BENCH_OPTIONS },
] as const

/** Distinct starting candidates, so ranking and tournaments see a real spread of scores. */
function initialPopulation(size: number): readonly Candidate[] {
  const result: Candidate[] = []

  for (let index = 0; index < size; index += 1) {
    result.push(permutation(CANDIDATE_LENGTH, SEED + index))
  }

  return result
}

function mutateSelected(context: EvolutionContext<Candidate>, selected: readonly number[]): readonly Candidate[] {
  const { snapshot, random } = context

  return selected.map((selectedIndex) => {
    const parent = snapshot.population[selectedIndex].value
    const first = Math.floor(random() * parent.length)
    const second = Math.floor(random() * parent.length)

    return inversionMutation(parent, first, second)
  })
}

for (const { size, options } of POPULATIONS) {
  const label = size.toLocaleString()
  const population = initialPopulation(size)

  describe(`evolution.step() (population ${label}, candidates of ${CANDIDATE_LENGTH})`, () => {
    const tournamentEngine = evolution<Candidate>({
      initialPopulation: population,
      evaluate: displacement,
      objective: 'minimize',
      random: splitmix32(SEED),
      nextPopulation: (context) =>
        mutateSelected(
          context,
          tournamentSelection(
            context.random,
            context.snapshot.population.map(({ score }) => score),
            size,
            3,
            'minimize',
          ),
        ),
    })

    const rankEngine = evolution<Candidate>({
      initialPopulation: population,
      evaluate: displacement,
      objective: 'minimize',
      random: splitmix32(SEED),
      nextPopulation: (context) =>
        mutateSelected(
          context,
          rankSelection(
            context.random,
            context.snapshot.population.map(({ score }) => score),
            size,
            'minimize',
          ),
        ),
    })

    test('tournament and rank policies', async ({ bench }) => {
      await bench.compare(
        bench('tournament policy (t = 3)', () => {
          benchmarkSink[0] = tournamentEngine.step().best.score
        }),
        bench('rank policy', () => {
          benchmarkSink[0] = rankEngine.step().best.score
        }),
        options,
      )
    })
  })

  describe(`evolution.run(10) from a fresh engine (population ${label})`, () => {
    test('tournament policy (t = 3)', async ({ bench }) => {
      await bench('construct and run 10 generations, tournament policy (t = 3)', () => {
        const engine = evolution<Candidate>({
          initialPopulation: population,
          evaluate: displacement,
          objective: 'minimize',
          random: splitmix32(SEED),
          nextPopulation: (context) =>
            mutateSelected(
              context,
              tournamentSelection(
                context.random,
                context.snapshot.population.map(({ score }) => score),
                size,
                3,
                'minimize',
              ),
            ),
        })

        benchmarkSink[0] = engine.run(10).best.score
      }).run(options)
    })
  })
}
