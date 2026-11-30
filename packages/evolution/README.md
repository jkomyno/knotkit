# `knotkit/evolution`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/evolution&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fevolution)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/evolution/)

`knotkit/evolution` runs a genetic algorithm one generation at a time: it scores a population, hands the caller a frozen
snapshot, and applies whatever next-generation policy the caller returns. It ships tournament and rank selection plus
order crossover and permutation mutations for problems such as routing and scheduling.

Every source of randomness is injected, so the same inputs and seed replay the same evolution in browsers, Node.js, and
Bun.

## Install

```bash
npm install knotkit
```

`knotkit/evolution` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { evolution, inversionMutation } from 'knotkit/evolution'
import { splitmix32 } from 'knotkit/prng'

const engine = evolution<readonly number[]>({
  initialPopulation: [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [3, 1, 2, 0],
  ],
  evaluate: (candidate) => candidate.reduce((total, value, index) => total + Math.abs(value - index), 0),
  objective: 'minimize',
  random: splitmix32(42),
  nextPopulation: ({ snapshot }) => snapshot.population.map(({ value }) => inversionMutation(value, 1, 2)),
})

engine.run(20)
engine.snapshot().best // { value, score }
```

A policy usually selects parents by index first, then builds exactly one new candidate per slot:

```ts
import { type EvolutionContext, inversionMutation, rankSelection } from 'knotkit/evolution'

const nextPopulation = ({ snapshot, random }: EvolutionContext<readonly number[]>) => {
  const scores = snapshot.population.map(({ score }) => score)
  const selected = rankSelection(random, scores, scores.length, 'minimize')

  return selected.map((index) => inversionMutation(snapshot.population[index].value, 1, 2))
}
```

The policy must return exactly the current population size. The engine freezes its arrays and wrapper records, but it
cannot clone or deep-freeze arbitrary candidate values supplied by callers.

### Demo

Compare the best score so far with the best score of each generation as the candidates change.

Run from a repository checkout.

```sh
bun run demo:evolution
```

![The best-so-far displacement steps down to zero at generation 8 and stays there, while the best of each later generation returns to between 2 and 6 in 19 of 22 generations.](./figures/permutation-evolution.png)

The demo uses rank selection and swap mutation on 12 seeded permutations of eight items. Across 30 generations, the best
result stays available even when every candidate in a later generation scores worse.

## API

### Engine

`evolution<T>(options)` returns an `Evolution<T>`. `EvolutionOptions<T>` carries `initialPopulation`, `evaluate`,
`objective`, `random`, and `nextPopulation`. `Objective` is `'minimize' | 'maximize'`.

| Member             | Description                                                                     | Complexity                          |
| ------------------ | ------------------------------------------------------------------------------- | ----------------------------------- |
| `kind`             | Engine discriminant, `'evolution'`                                              | O(1)                                |
| `snapshot()`       | The current frozen snapshot, without evaluating, advancing, or drawing          | O(1)                                |
| `step()`           | Produces and evaluates exactly one next population, returns its frozen snapshot | O(n) plus evaluator and policy work |
| `run(generations)` | Executes exactly that many steps, retaining no intermediate trace               | O(generations) steps                |

Construction copies and evaluates the initial population once. `nextPopulation` receives an `EvolutionContext<T>` of
`{ snapshot, random }`. Each `EvolutionSnapshot<T>` is frozen and reports:

| Field                           | Description                                                          |
| ------------------------------- | -------------------------------------------------------------------- |
| `kind`                          | Snapshot discriminant, `'evolution-snapshot'`                        |
| `generation`                    | The number of completed steps                                        |
| `population`                    | The current `EvaluatedCandidate<T>` records, each `{ value, score }` |
| `generationBest`                | The best candidate of the current generation                         |
| `best`                          | The first best candidate seen across every generation                |
| `meanScore`                     | The mean score of the current population                             |
| `worstScore`                    | The worst score of the current population                            |
| `generationsWithoutImprovement` | Generations since the last strict improvement                        |

Equal scores never replace the historical `best`. Stopping rules belong to the caller: inspect snapshots between bounded
`step()` or `run()` calls, and retain them when a trace is needed, because the engine keeps only the current generation.

### Selection

Selection functions return indices into the original score array. All four validate each score as finite and leave the
score array unchanged.

| Function                                                                        | Returns             | Time                                         | Auxiliary space |
| ------------------------------------------------------------------------------- | ------------------- | -------------------------------------------- | --------------- |
| `tournamentSelection(random, scores, selectionSize, tournamentSize, objective)` | `readonly number[]` | O(k(n + t log t)) with Floyd subset sampling | O(t + k)        |
| `exponentialRankWeights(scores, objective)`                                     | `readonly number[]` | O(n log n)                                   | O(n)            |
| `exponentialRankLogWeights(scores, objective)`                                  | `readonly number[]` | O(n log n)                                   | O(n)            |
| `rankSelection(random, scores, selectionSize, objective)`                       | `readonly number[]` | O(n log n + kn)                              | O(n + k)        |

- `tournamentSelection` samples distinct indices inside each tournament and may select the same winner across
  tournaments. Ties keep the first sampled index.
- `exponentialRankWeights` orders scores from best to worst and assigns `Math.exp(-rank)`. Equal scores use competition
  ranks, so they receive equal weights. A one-item population returns `[1]`. At very low ranks, `Math.exp(-rank)` may
  underflow to zero.
- `exponentialRankLogWeights` returns `-rank` from that same ranking pass, so a one-item population returns `[0]` and
  every entry stays finite and eligible for `weightedSampleFromLogWeights` in `knotkit/sampling`.
- `rankSelection` applies `exponentialRankWeights` through `weightedChoice` once per output, selecting with replacement.

### Permutation operators

Every operator returns a new array and never mutates its input. Indices are inclusive.

| Function                                     | Returns        | Time          | Auxiliary space |
| -------------------------------------------- | -------------- | ------------- | --------------- |
| `orderCrossover(first, second, cut)`         | `readonly T[]` | O(n) expected | O(n)            |
| `swapMutation(values, first, second)`        | `readonly T[]` | O(n)          | O(n)            |
| `inversionMutation(values, first, second)`   | `readonly T[]` | O(n)          | O(n)            |
| `rotateLeftMutation(values, first, second)`  | `readonly T[]` | O(n)          | O(n)            |
| `rotateRightMutation(values, first, second)` | `readonly T[]` | O(n)          | O(n)            |

`orderCrossover` takes an inclusive ascending `cut` tuple. Both parents must have equal length and the same unique
values under JavaScript `Set` equality. Each child preserves one cut segment and fills remaining positions in the other
parent's cyclic order. Swap and inversion accept either index order; rotations require `first <= second`. Equal indices
remain valid fresh-array no-ops.

Here `n` is population or permutation length, `k` is the requested selection size, and `t` is tournament size.

## Errors

Invalid inputs throw `EvolutionInvalidInputError`, an `InvalidInputError` from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit) carrying `moduleName: 'knotkit/evolution'` and a code from
`EVOLUTION_INVALID_INPUT_ERROR_CODES`; `EVOLUTION_ERROR_CODES` and `EvolutionErrorCode` are the package-wide aggregates.

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { swapMutation } from 'knotkit/evolution'

try {
  swapMutation([1, 2, 3], 0, 9)
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/evolution') {
    error.code // 'INVALID_INDEX'
  }
}
```

| Class                        | Code                       | Thrown when                                                           |
| ---------------------------- | -------------------------- | --------------------------------------------------------------------- |
| `EvolutionInvalidInputError` | `EMPTY_POPULATION`         | A population contains no candidate                                    |
| `EvolutionInvalidInputError` | `INVALID_GENERATION_COUNT` | A generation count that is not a non-negative safe integer            |
| `EvolutionInvalidInputError` | `INVALID_SCORE`            | A score that is not finite                                            |
| `EvolutionInvalidInputError` | `INVALID_OBJECTIVE`        | An objective other than `'minimize'` or `'maximize'`                  |
| `EvolutionInvalidInputError` | `INVALID_SELECTION_SIZE`   | A selection size that is not a non-negative safe integer              |
| `EvolutionInvalidInputError` | `INVALID_TOURNAMENT_SIZE`  | A tournament size that is not a safe integer in `1..populationSize`   |
| `EvolutionInvalidInputError` | `INVALID_PERMUTATION`      | A permutation operand that is not an array                            |
| `EvolutionInvalidInputError` | `INVALID_INDEX`            | An index outside the permutation, or a rotation with `first > second` |
| `EvolutionInvalidInputError` | `INVALID_CUT`              | A cut that is not an ascending inclusive pair inside both parents     |
| `EvolutionInvalidInputError` | `DUPLICATE_ELEMENT`        | An `orderCrossover` parent contains a repeated element                |
| `EvolutionInvalidInputError` | `UNEQUAL_PARENT_DOMAIN`    | `orderCrossover` parents differ in length or in their set of elements |

Invalid random draws surface `knotkit/prng`'s `PrngInvalidInputError`, and selection validation from `knotkit/sampling`
surfaces that package's errors; neither is relabeled. Exceptions thrown by an injected `evaluate` or `nextPopulation`
callback pass through unchanged.

## Performance

These figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
from `packages/evolution` on the target hardware before using them for a runtime decision. Each number is the fastest
measured sample, in milliseconds, with populations and engines built outside the timed bodies.

| Workload                                                         | Time  |
| ---------------------------------------------------------------- | ----- |
| `step()`, population 256 of length-64 candidates, tournament t=3 | 0.120 |
| `step()`, same population, rank selection                        | 0.181 |
| Construct plus `run(10)`, population 256                         | 1.266 |
| `tournamentSelection`, 2,048 from 2,048, t = 2                   | 0.287 |
| `tournamentSelection`, 2,048 from 2,048, t = 8                   | 1.035 |
| `rankSelection`, 2,048 from 2,048                                | 8.640 |
| `exponentialRankWeights`, 2,048 scores                           | 0.150 |
| `orderCrossover`, length 4,096                                   | 0.183 |
| `swapMutation`, length 4,096                                     | 0.002 |
| `inversionMutation`, length 4,096                                | 0.006 |

Selection dominates a generation: `rankSelection` pays a full cumulative scan per selected index, which is why it is
roughly 25x slower than a size-two tournament at 2,048 candidates. `orderCrossover` is one to two orders of magnitude
more expensive than any mutation because it builds a `Set`, a donor cycle, and a filtered remainder against a single
copy. Engine overhead is small: construction plus ten generations of a 256-candidate population costs about as much as a
handful of selection calls.

## How it works

The engine is a state machine over one current generation. It holds the evaluated population, the generation counter,
the historical best, and the stagnation counter, and replaces all of them on each `step()`, so `run(10_000)` costs the
same memory as `run(1)`. It never calls a clock or allocates its own random source; it draws only through the
`RandomSource` the caller supplied and hands that source to the policy through the context.

Selection is index-based rather than value-based. Returning indices into the caller's own score array leaves candidate
identity, cloning, and mutation policy with the caller. The competition-rank pass behind both weight helpers sorts once
and assigns tied scores equal ranks, with the next distinct score's rank counting every candidate before it — the
standard "1224" ranking — so a tie never biases selection toward whichever equal candidate sorted first.

## References

- [The source solver at commit `76c13d207cb52e7a3d2dfb1a90d490deb38856d5`](https://github.com/jkomyno/combinatorial-optimization-tsp/tree/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic),
  the provenance for the tournament, ranking, order-crossover, mutation, and population-state ideas adapted here.

## License

`knotkit/evolution` is available under the [MIT License](../LICENSE).
