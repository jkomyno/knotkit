# `@knotkit/evolution`

`@knotkit/evolution` provides a deterministic population state machine, index-based parent selection, and immutable
permutation operators. Callers supply scoring, next-generation policy, and every source of randomness, so the same
inputs and source state replay the same evolution in browsers and Node.js.

## Install

```bash
pnpm add @knotkit/evolution @knotkit/prng
```

## Evolve a population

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

## Engine state

Construction copies and evaluates the initial population once. `step()` calls `nextPopulation` once, evaluates every
returned candidate once, advances the generation, and returns the new frozen snapshot. `snapshot()` returns the same
current snapshot without evaluating, advancing, or consuming randomness. `run(generations)` performs exactly that many
steps and retains only the final current state, not an intermediate trace.

Each snapshot reports the current population, current generation best, first best candidate seen across every
generation, mean score, worst score, and the number of generations without a strict improvement. Equal scores never
replace the historical best, which keeps replayed traces stable.

Stopping rules belong to the caller. Inspect snapshots between bounded `step()` or `run()` calls when a score,
stagnation, or application budget should stop the process. Callers that need a trace can retain those snapshots
themselves; the engine does not grow storage with generation count.

## Selection

Selection functions return indices into the original score array, leaving candidate identity and cloning to the
policy:

- `tournamentSelection` samples distinct indices inside each tournament and may select the same winner across
  tournaments. Ties keep the first sampled index.
- `exponentialRankWeights` orders scores from best to worst and assigns `Math.exp(-rank)`. Equal scores use competition
  ranks, so they receive equal weights; the next distinct score's rank counts every candidate before it. A one-item
  population returns `[1]`. At very low ranks, JavaScript's numeric `Math.exp(-rank)` may underflow to zero.
- `exponentialRankLogWeights` returns `-rank` from that same ranking pass, so `Math.exp` of every entry equals the
  matching `exponentialRankWeights` entry and a one-item population returns `[0]`. The log-weight form never
  underflows: every rank stays finite and separable, which keeps every candidate eligible for
  `weightedSampleFromLogWeights` in `@knotkit/sampling`.
- `rankSelection` applies those aligned weights through `weightedChoice` once per output, selecting with replacement.
  With-replacement choice over a cumulative sum needs finite weights, so it keeps the `Math.exp(-rank)` form.

All four helpers validate each score as finite and leave the score array unchanged. `tournamentSelection` uses
`sampleIndices` from `@knotkit/sampling`, and `rankSelection` uses its public weighted-choice entrypoint. No helper owns
or creates a hidden random source.

## Permutation operators

`orderCrossover(first, second, cut)` accepts an inclusive ascending cut. Both parents must have equal length and the
same unique values under JavaScript `Set` equality. Each child preserves one cut segment and fills remaining positions
in the other parent's cyclic order.

`swapMutation`, `rotateLeftMutation`, `rotateRightMutation`, and `inversionMutation` each return a new array and never
mutate the input. Indices are inclusive. Swap and inversion accept either index order; rotations require `first <=
second`. Equal indices remain valid fresh-array no-ops.

## Complexity

| Operation                | Time                                         | Auxiliary space |
| ------------------------ | -------------------------------------------- | --------------- |
| Engine construction/step | O(n) plus evaluator and policy work          | O(n)            |
| Tournament selection     | O(k(n + t log t)) with Floyd subset sampling | O(t + k)        |
| Rank weights/log-weights | O(n log n)                                   | O(n)            |
| Rank selection           | O(n log n + kn)                              | O(n + k)        |
| Order crossover          | O(n) expected                                | O(n)            |
| One mutation             | O(n)                                         | O(n)            |

Here `n` is population or permutation length, `k` is the requested selection size, and `t` is tournament size.

## Determinism and failures

Engine construction and methods are deterministic when candidate values, `evaluate`, `nextPopulation`, and the
injected `RandomSource` are deterministic. Exceptions from injected callbacks pass through unchanged.

Invalid package inputs throw `EvolutionInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying
`packageName: '@knotkit/evolution'`, `_tag: 'InvalidInputError'`, and one of the codes in
`EVOLUTION_INVALID_INPUT_ERROR_CODES`:

- `EMPTY_POPULATION`, `INVALID_GENERATION_COUNT`, `INVALID_SCORE`, or `INVALID_OBJECTIVE` for engine and score-domain
  inputs.
- `INVALID_SELECTION_SIZE` or `INVALID_TOURNAMENT_SIZE` for selection bounds.
- `INVALID_PERMUTATION`, `INVALID_INDEX`, `INVALID_CUT`, `DUPLICATE_ELEMENT`, or `UNEQUAL_PARENT_DOMAIN` for
  permutation inputs.

Random-source validation remains owned by `@knotkit/prng`. Invalid draws surface its `PrngInvalidInputError` without
being relabeled. Selection validation from `@knotkit/sampling` behaves the same way.

## References

- [The source solver at commit `76c13d207cb52e7a3d2dfb1a90d490deb38856d5`](https://github.com/jkomyno/combinatorial-optimization-tsp/tree/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic),
  the provenance for the tournament, ranking, order-crossover, mutation, and population-state ideas adapted here.

## License

`@knotkit/evolution` is available under the [MIT License](./LICENSE).
