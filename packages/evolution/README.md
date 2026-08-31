# `@knotkit/evolution`

[![npm version](https://img.shields.io/npm/v/@knotkit/evolution?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/evolution)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/evolution?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fevolution)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fevolution&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fevolution)

`@knotkit/evolution` provides a deterministic population state machine, index-based parent selection, and immutable
permutation operators. Callers supply scoring, next-generation policy, and every source of randomness, so the same
inputs and source state replay the same evolution in browsers and Bun.

## Install

```bash
bun add @knotkit/evolution @knotkit/prng
```

## Use

```ts
import { evolution, inversionMutation, rankSelection } from '@knotkit/evolution'
import { splitmix32 } from '@knotkit/prng'

const engine = evolution<readonly number[]>({
  initialPopulation: [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [3, 1, 2, 0],
  ],
  evaluate: (candidate) => candidate.reduce((total, value, index) => total + Math.abs(value - index), 0),
  objective: 'minimize',
  random: splitmix32(42),
  nextPopulation: ({ snapshot, random }) => {
    const scores = snapshot.population.map(({ score }) => score)
    const selectedIndices = rankSelection(random, scores, scores.length, 'minimize')

    // Selection helpers guarantee an index inside the current population.
    return selectedIndices.map((selectedIndex) => inversionMutation(snapshot.population[selectedIndex].value, 1, 2))
  },
})

engine.run(20)
engine.snapshot().best
```

The policy selects source indices, creates new candidate arrays, and returns exactly the current population size.
Candidate values are an immutable boundary: the engine freezes its arrays and wrapper records, but it cannot clone or
deep-freeze arbitrary values supplied by callers.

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

Construction copies and evaluates the initial population once. `step()` calls `nextPopulation` once, evaluates every
returned candidate once, advances the generation, and returns the new frozen snapshot. `run(generations)` performs
exactly that many steps and retains only the final current state, not an intermediate trace.

`nextPopulation` receives an `EvolutionContext<T>` of `{ snapshot, random }`. Each `EvolutionSnapshot<T>` is frozen and
reports:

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

Equal scores never replace the historical `best`, which keeps replayed traces stable.

Stopping rules belong to the caller. Inspect snapshots between bounded `step()` or `run()` calls when a score,
stagnation, or application budget should stop the process. Callers that need a trace can retain those snapshots
themselves; the engine does not grow storage with generation count.

### Selection

Selection functions return indices into the original score array, leaving candidate identity and cloning to the policy.
All four validate each score as finite and leave the score array unchanged.

| Function                                                                        | Returns             | Time                                         | Auxiliary space |
| ------------------------------------------------------------------------------- | ------------------- | -------------------------------------------- | --------------- |
| `tournamentSelection(random, scores, selectionSize, tournamentSize, objective)` | `readonly number[]` | O(k(n + t log t)) with Floyd subset sampling | O(t + k)        |
| `exponentialRankWeights(scores, objective)`                                     | `readonly number[]` | O(n log n)                                   | O(n)            |
| `exponentialRankLogWeights(scores, objective)`                                  | `readonly number[]` | O(n log n)                                   | O(n)            |
| `rankSelection(random, scores, selectionSize, objective)`                       | `readonly number[]` | O(n log n + kn)                              | O(n + k)        |

- `tournamentSelection` samples distinct indices inside each tournament and may select the same winner across
  tournaments. Ties keep the first sampled index.
- `exponentialRankWeights` orders scores from best to worst and assigns `Math.exp(-rank)`. Equal scores use competition
  ranks, so they receive equal weights; the next distinct score's rank counts every candidate before it. A one-item
  population returns `[1]`. At very low ranks, JavaScript's numeric `Math.exp(-rank)` may underflow to zero.
- `exponentialRankLogWeights` returns `-rank` from that same ranking pass, so `Math.exp` of every entry equals the
  matching `exponentialRankWeights` entry and a one-item population returns `[0]`. The log-weight form never underflows:
  every rank stays finite and separable, which keeps every candidate eligible for `weightedSampleFromLogWeights` in
  `@knotkit/sampling`.
- `rankSelection` applies those aligned weights through `weightedChoice` once per output, selecting with replacement.
  With-replacement choice over a cumulative sum needs finite weights, so it keeps the `Math.exp(-rank)` form.

`tournamentSelection` uses `sampleIndices` from `@knotkit/sampling`, and `rankSelection` uses its public weighted-choice
entrypoint. No helper owns or creates a hidden random source.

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
parent's cyclic order.

Swap and inversion accept either index order; rotations require `first <= second`. Equal indices remain valid
fresh-array no-ops.

Here `n` is population or permutation length, `k` is the requested selection size, and `t` is tournament size.

## Errors

Invalid package inputs throw `EvolutionInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying
`packageName: '@knotkit/evolution'`, `_tag: 'InvalidInputError'`, and one of the codes in
`EVOLUTION_INVALID_INPUT_ERROR_CODES`. `EvolutionErrorCode` is the package-wide union, which is currently identical
because evolution has no parse errors.

```ts
import { EvolutionInvalidInputError, swapMutation } from '@knotkit/evolution'

try {
  swapMutation([1, 2, 3], 0, 9)
} catch (error) {
  if (error instanceof EvolutionInvalidInputError) {
    error.code // 'INVALID_INDEX'
  }
}
```

- `EMPTY_POPULATION`, `INVALID_GENERATION_COUNT`, `INVALID_SCORE`, or `INVALID_OBJECTIVE` for engine and score-domain
  inputs.
- `INVALID_SELECTION_SIZE` or `INVALID_TOURNAMENT_SIZE` for selection bounds.
- `INVALID_PERMUTATION`, `INVALID_INDEX`, `INVALID_CUT`, `DUPLICATE_ELEMENT`, or `UNEQUAL_PARENT_DOMAIN` for permutation
  inputs.

Random-source validation remains owned by `@knotkit/prng`. Invalid draws surface its `PrngInvalidInputError` without
being relabeled. Selection validation from `@knotkit/sampling` behaves the same way. Exceptions thrown by an injected
`evaluate` or `nextPopulation` callback pass through unchanged.

## Performance

Run the evolution benchmarks with:

```bash
bun --bun run --filter @knotkit/evolution bench
```

These figures are historical. Re-run the command on the target hardware before using them for a runtime decision.
Populations, permutations, and scores are built with a seeded `splitmix32` outside the timed bodies, and every engine is
constructed outside the body it steps. Each number is the fastest measured sample, in milliseconds. Speed varies by
machine.

There is no third-party competitor here; the comparisons are between this package's own strategies, which is the choice
a caller actually faces.

| Workload                                                         | Time  |
| ---------------------------------------------------------------- | ----- |
| `step()`, population 256 of length-64 candidates, tournament t=3 | 0.120 |
| `step()`, same population, rank selection                        | 0.181 |
| Construct plus `run(10)`, population 256                         | 1.266 |
| `tournamentSelection`, 2,048 from 2,048, t = 2                   | 0.287 |
| `tournamentSelection`, 2,048 from 2,048, t = 8                   | 1.035 |
| `rankSelection`, 2,048 from 2,048                                | 8.640 |
| `exponentialRankWeights`, 2,048 scores                           | 0.150 |
| `exponentialRankLogWeights`, 2,048 scores                        | 0.137 |
| `orderCrossover`, length 4,096                                   | 0.183 |
| `swapMutation`, length 4,096                                     | 0.002 |
| `inversionMutation`, length 4,096                                | 0.006 |
| `rotateLeftMutation`, length 4,096                               | 0.005 |
| `rotateRightMutation`, length 4,096                              | 0.005 |

Selection dominates a generation. `rankSelection` costs O(n log n + kn): one ranking pass plus a full cumulative scan
per selected index, which is why it is roughly 25x slower than a size-two tournament at 2,048 candidates and why the gap
widens with population size. Tournament cost scales with tournament size, as its complexity predicts. The two
rank-weight helpers share a ranking pass and differ only in the final map, so `exponentialRankLogWeights` is marginally
cheaper by skipping `Math.exp`. Among the operators, `orderCrossover` is one to two orders of magnitude more expensive
than any mutation: it builds a `Set`, a donor cycle, and a filtered remainder, against a single copy for the mutations.
Engine overhead itself is small — construction plus ten generations of a 256-candidate population costs about as much as
a handful of selection calls.

## How it works

The engine is a state machine over one current generation. It holds the evaluated population, the generation counter,
the historical best, and the stagnation counter in closure scope, and it replaces all of them on each `step()`. Nothing
accumulates with generation count, which is why `run(10_000)` costs the same memory as `run(1)`.

Every source of nondeterminism is injected. The engine never calls a clock, never allocates its own random source, and
draws only through the `RandomSource` the caller supplied — which it hands back to the policy through the context rather
than consuming behind its back. Construction and both methods are therefore deterministic whenever candidate values,
`evaluate`, `nextPopulation`, and the injected source are deterministic: the same inputs and the same source state
replay the same evolution, snapshot for snapshot.

Selection is index-based rather than value-based for the same reason. Returning indices into the caller's own score
array leaves candidate identity, cloning, and mutation policy entirely with the caller, so no helper has to decide
whether two equal-scoring candidates are the same candidate. The competition-rank pass that backs both weight helpers
sorts once and assigns tied scores equal ranks, with the next distinct score's rank counting every candidate before it —
the standard "1224" ranking — so a tie can never bias selection toward whichever equal candidate happened to sort first.

## References

- [The source solver at commit `76c13d207cb52e7a3d2dfb1a90d490deb38856d5`](https://github.com/jkomyno/combinatorial-optimization-tsp/tree/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic),
  the provenance for the tournament, ranking, order-crossover, mutation, and population-state ideas adapted here.

## License

`@knotkit/evolution` is available under the [MIT License](./LICENSE).
